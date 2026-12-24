import { beforeAll, describe, expect, test } from 'vitest'
import { scan, type ScanResult, verifyFix } from '../../src/core/rls/scan'

const META = `(auth.jwt() -> 'user_metadata' ->> 'role')`
const [OPEN, REVIEW, PASS] = [['reproduced', 'reproduced', 'reproduced'], ['needs_review', 'needs_review', 'needs_review'], ['passed', 'passed', 'passed']]
const FUNCTIONS = `
  create function by_jwt() returns boolean language sql stable as $$ select ${META} = 'admin' $$;
  create function inner_users() returns text language sql stable security definer as $$ select raw_user_meta_data ->> 'role' from auth.users where id = auth.uid() $$;
  create function by_users() returns boolean language plpgsql stable security definer as $$ begin return coalesce(inner_users() = 'admin', false); end $$;
  create function loop_a() returns boolean language plpgsql stable as $$ begin return false and loop_b(); end $$;
  create function loop_b() returns boolean language plpgsql stable as $$ begin return (${META} = 'x') and loop_a(); end $$;
  -- 정책이 부르지 않는 가입 트리거
  create table public.nicknames(user_id uuid primary key references auth.users, nickname text, phone text);
  alter table public.nicknames enable row level security; create policy own on nicknames for all using (user_id = auth.uid());
  create function handle_new_user() returns trigger language plpgsql security definer as $$ begin insert into public.nicknames(user_id, nickname) values (new.id, new.raw_user_meta_data ->> 'name'); return new; end $$;
  create trigger on_signup after insert on auth.users for each row execute function handle_new_user();`
const POLICIES: Record<string, [clause: string, statuses: string[]]> = {
  equal: [`${META} = 'admin'`, OPEN],
  selected: [`((select auth.jwt()) -> 'user_metadata' ->> 'role') = 'admin'`, OPEN],
  path: [`(auth.jwt() #>> '{user_metadata,role}') = 'admin'`, OPEN],
  list: [`${META} in ('admin', 'staff')`, OPEN],
  flag: [`(auth.jwt() -> 'user_metadata' ->> 'is_admin')::boolean`, OPEN],
  org: [`org_id = (auth.jwt() -> 'user_metadata' ->> 'org_id')::uuid`, OPEN],
  fn_jwt: ['by_jwt()', OPEN],
  fn_users: ['by_users()', OPEN],
  state: [`${META} = 'editor' and status = 'review'`, REVIEW],
  contains: [`auth.jwt() -> 'user_metadata' @> '{"role":"admin"}'`, REVIEW],
  app: [`(auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'`, PASS],
  mine: [`${META} = 'admin' and user_id = auth.uid()`, PASS],
  both: [`${META} = 'admin' and (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'`, PASS],
}
const create = (name: string, clause: string) => `create table public.${name}(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users, phone text,
  org_id uuid not null default gen_random_uuid(), status text not null default 'draft');
  alter table public.${name} enable row level security; create policy own on public.${name} for all using (user_id = auth.uid());
  create policy trusted on public.${name} for all to authenticated using (${clause});`
const file = (...sql: string[]) => [{ path: '1.sql', content: sql.join('\n') }]
const get = (result: ScanResult, id: string) => result.findings.find((f) => f.id === id)!
const statuses = (result: ScanResult, name: string) => ['read', 'write', 'insert'].map((rule) => get(result, `rls/${rule}:public.${name}`).status)

describe('정책 식의 모양', () => {
  let result: ScanResult
  beforeAll(async () => {
    result = await scan(file(FUNCTIONS, ...Object.entries(POLICIES).map(([name, [clause]]) => create(name, clause))))
    expect(result.failures).toEqual([])
  })
  test.each(Object.entries(POLICIES))('%s', (name, [, expected]) => expect(statuses(result, name)).toEqual(expected))
  test('가입 트리거가 값을 복사하는 것은 알리지 않는다', () => expect(statuses(result, 'nicknames')).toEqual(PASS))

  test('무엇을 바꿨는지와 원인 정책을 보여준다', () => {
    const read = get(result, 'rls/read:public.equal')
    expect(read.title).toBe('다른 회원이 자기 user_metadata를 바꿔(role: admin) equal에서 회원 2명의 연락처를 읽었습니다.')
    expect(read.impact).toContain('회원이 스스로 바꿀 수 있습니다')
    expect(read.evidence[0]).toMatchObject({ kind: 'code', excerpt: expect.stringContaining('create policy trusted') })
    expect(get(result, 'rls/read:public.org').title).toContain('org_id: 다른 회원과 같은 값')
    expect(get(result, 'rls/read:public.state').severity).toBe('high')
    expect(get(result, 'rls/read:public.contains').impact).toContain('시험하지 못했습니다')
  })

  test('비회원과 본인의 결과는 바뀌지 않는다', () => {
    expect(result.attacks.filter((a) => a.metadata && a.actor !== 'userB')).toEqual([])
  })
})

test('서로 부르는 함수가 있어도 끝난다', async () => {
  const result = await scan(file(FUNCTIONS, create('t', 'loop_a()')))
  expect(statuses(result, 't')).not.toContain('reproduced')
})

test('주인이나 민감 정보가 없으면 확인 필요까지만 알리고, 공개해도 된다고 하지 않는다', async () => {
  const result = await scan(file(`create table public.settings(id serial primary key, title text); alter table settings enable row level security;
    create policy p on settings for all using (${META} = 'admin');`))
  expect(statuses(result, 'settings')).toEqual(REVIEW)
  for (const rule of ['read', 'write', 'insert']) {
    const finding = get(result, `rls/${rule}:public.settings`)
    expect(finding.severity).toBe('high')
    expect(`${finding.impact}${finding.fix?.guidance}`).not.toContain('공개')
  }
})

test('공개 의도로 지정하면 읽기만 통과한다', async () => {
  const result = await scan(file(create('t', POLICIES.equal![0])), { publicTables: new Set(['public.t']) })
  expect(statuses(result, 't')).toEqual(['passed', 'reproduced', 'reproduced'])
})

describe('수정안', () => {
  test('서버만 바꿀 수 있는 값을 보게 바꾸면 막히고 본인은 그대로 쓴다', async () => {
    const files = file(create('t', POLICIES.equal![0]))
    const before = await scan(files)
    const fix = get(before, 'rls/read:public.t').fix!
    expect(fix.sql).toContain(`'app_metadata'`)
    expect(fix.sql).not.toContain('drop policy')
    expect(fix.guidance).toContain('서버')
    expect(await verifyFix(files, 'public.t', fix.sql!, before)).toMatchObject({ fixed: true, ownerPreserved: true })
  })

  test('함수 안에서 보면 함수 이름만 안내한다', async () => {
    const fix = get(await scan(file(FUNCTIONS, create('t', 'by_users()'))), 'rls/read:public.t').fix!
    expect(fix.sql).toBeUndefined()
    expect(fix.guidance).toContain('by_users')
  })

  test('다른 원인과 함께 있으면 둘 다 막는다', async () => {
    const files = file(`create table public.t(id serial primary key, user_id uuid not null references auth.users, phone text); alter table t enable row level security;
      create policy r on t for select using (true); create policy own on t for all using (user_id = auth.uid()); create policy w on t for update using (${META} = 'admin');`)
    const before = await scan(files)
    expect(statuses(before, 't')).toEqual(['reproduced', 'reproduced', 'passed'])
    expect(await verifyFix(files, 'public.t', get(before, 'rls/write:public.t').fix!.sql!, before)).toMatchObject({ fixed: true })
  })

  test('값을 바꾸지 않아도 열리게 만들면 고쳐졌다고 하지 않는다', async () => {
    const files = file(create('t', POLICIES.equal![0]))
    const before = await scan(files)
    const after = await verifyFix(files, 'public.t', 'drop policy trusted on t; create policy trusted on t for all to authenticated using (true);', before)
    expect(after.fixed).toBe(false)
    expect(after.newlyExposed).toContainEqual({ actor: 'userB', operation: 'select' })
  })
})
