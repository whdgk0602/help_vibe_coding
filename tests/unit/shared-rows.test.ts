import { beforeAll, describe, expect, test } from 'vitest'
import { scan, type ScanResult, verifyFix } from '../../src/core/rls/scan'

const MINE = 'user_id = auth.uid()'
const [PASS, REVIEW] = [['passed', 'passed', 'passed'], ['needs_review', 'needs_review', 'needs_review']]
const POLICIES: Record<string, [clause: string, statuses: string[]]> = {
  either: [`is_public or ${MINE}`, REVIEW],
  reversed: ["user_id = (select auth.uid()) or status = 'published'", REVIEW],
  outer: [`(is_public or ${MINE}) and deleted_at is null`, REVIEW],
  drafts: [`(status = 'draft' and ${MINE}) or status = 'published'`, REVIEW],
  team: ['is_public or exists (select 1 from public.members m where m.user_id = auth.uid() and m.team = 7)', REVIEW],
  score: [`score > 100 or ${MINE}`, REVIEW],
  cases: [`case when is_public then true else ${MINE} end`, REVIEW],
  orphan: [`user_id is null or ${MINE}`, PASS],
  both: [`is_public and ${MINE}`, PASS],
  alone: ['is_public', REVIEW],
}
const create = (name: string, clause: string, extra = '') => `create table public.${name}(id serial primary key, user_id uuid references auth.users, phone text,
  is_public boolean not null default false, status text not null default 'draft', deleted_at timestamptz, published_at timestamptz, score int not null default 0 ${extra});
  alter table public.${name} enable row level security; create policy p on public.${name} for all using (${clause});`
const file = (...sql: string[]) => [{ path: '1.sql', content: sql.join('\n') }]
const get = (result: ScanResult, id: string) => result.findings.find((f) => f.id === id)!
const statuses = (result: ScanResult, name: string) => ['read', 'write', 'insert'].map((rule) => get(result, `rls/${rule}:public.${name}`).status)

describe('정책 식의 모양', () => {
  let result: ScanResult
  beforeAll(async () => {
    result = await scan(file('create table public.members(user_id uuid references auth.users, team int, primary key (user_id, team)); alter table public.members enable row level security;',
      ...Object.entries(POLICIES).map(([name, [clause]]) => create(name, clause))))
  })
  test.each(Object.entries(POLICIES))('%s', (name, [, expected]) => expect(statuses(result, name)).toEqual(expected))

  test('열리는 조건만 설명하고, 시험한 것과 못 한 것을 구분한다', () => {
    const read = get(result, 'rls/read:public.either')
    expect(read).toMatchObject({ severity: 'low', impact: '이 조건을 만족하는 행에 접근했습니다: is_public' })
    expect(get(result, 'rls/write:public.either').severity).toBe('high')
    for (const name of ['score', 'cases']) expect(get(result, `rls/read:public.${name}`).impact).toContain('시험하지 못했습니다')
  })
})

test('제한 정책이 막으면 통과다', async () => {
  const result = await scan(file(create('t', `is_public or ${MINE}`), `create policy only_mine on t as restrictive for all using (${MINE});`))
  expect(statuses(result, 't')).toEqual(PASS)
})

test('공개 상태의 행을 만들 수 없으면 통과라고 하지 않는다', async () => {
  const result = await scan(file(create('t', `status = 'published' or ${MINE}`, ", check (status = 'draft' or published_at is not null)")))
  expect(get(result, 'rls/read:public.t')).toMatchObject({ status: 'needs_review', impact: expect.stringContaining('시험하지 못했습니다') })
})

test('관리자 명단으로 열리는 갈래는 명단으로만 알린다', async () => {
  const result = await scan(file('create table public.admins(user_id uuid primary key references auth.users); alter table public.admins enable row level security; create policy s on admins for select using (user_id = auth.uid());',
    create('t', `${MINE} or exists (select 1 from public.admins a where a.user_id = auth.uid())`)))
  expect(statuses(result, 't')).toEqual(PASS)
  expect(get(result, 'rls/roster:public.admins').status).toBe('needs_review')
})

test('공개 의도로 지정하면 읽기만 통과한다', async () => {
  const result = await scan(file(create('t', `is_public or ${MINE}`)), { publicTables: new Set(['public.t']) })
  expect(statuses(result, 't')).toEqual(['passed', 'needs_review', 'needs_review'])
})

test('쓰기를 고쳐도 공개 읽기 정책을 지우지 않고, 원인으로 열린 정책을 보여준다', async () => {
  const files = file(`create table public.t(id serial primary key, user_id uuid not null references auth.users, body text, is_public boolean not null default false);
    alter table t enable row level security;
    create policy readers on t for select using (is_public or ${MINE});
    create policy mine_too on t for select using (${MINE});
    create policy writers on t for insert with check (true);`)
  const result = await scan(files)
  expect(get(result, 'rls/read:public.t').evidence[0]).toMatchObject({ kind: 'code', excerpt: expect.stringContaining('policy readers') })
  const { status, fix } = get(result, 'rls/insert:public.t')
  expect(status).toBe('reproduced')
  expect(fix!.sql).not.toContain('readers')
  expect(await verifyFix(files, 'public.t', fix!.sql!, result)).toMatchObject({ fixed: true, lostAccess: [] })
})

test('누구나 고칠 수 있지만 공개한 행만 읽을 수 있으면, 공개한 행을 고칠 수 있다고 알린다', async () => {
  const table = (name: string, update: string) => `create table ${name}(id serial primary key, user_id uuid not null references auth.users, body text, is_public boolean not null default false, status text not null default 'draft');
    alter table ${name} enable row level security;
    create policy r on ${name} for select using (is_public or ${MINE});
    create policy w on ${name} for update using (${update});`
  const result = await scan(file(table('a', 'true'), table('b', "status = 'open'"), table('c', MINE)))
  const write = (name: string) => get(result, `rls/write:public.${name}`)
  expect(write('a')).toMatchObject({ status: 'needs_review', severity: 'high', impact: expect.stringMatching(/접근했습니다: is_public$/) })
  expect(write('b')).toMatchObject({ status: 'needs_review', severity: 'high', impact: expect.stringMatching(/접근했습니다: .*open.* and is_public$/) })
  expect(write('c').status).toBe('passed')
})
