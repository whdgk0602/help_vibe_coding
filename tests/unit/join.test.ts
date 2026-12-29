import { describe, expect, test } from 'vitest'
import { readCatalog } from '../../src/core/rls/catalog'
import { findJoins } from '../../src/core/rls/join'
import { scan } from '../../src/core/rls/scan'
import { seed } from '../../src/core/rls/seed'
import { sharedDb } from '../helpers/db'
import { joins, READ, SELF, T } from '../helpers/joins'
import { files, fixAndVerify } from '../helpers/scan'

const shared = sharedDb()
async function waysOf(sql: string) {
  await shared.db.exec(sql)
  const catalog = await readCatalog(shared.db)
  return (await findJoins(shared.db, catalog, await seed(shared.db, catalog))).map(({ joined }) => joined)
}
const brief = async (sql: string) => (await waysOf(sql)).map(({ by, values, raised }) => `${by}${raised ? '!' : ''} ${JSON.stringify(values)}`)

describe('스스로 들어갈 수 있는지', () => {
  test('어디에 어떻게 들어갔는지 적는다', async () =>
    expect(await waysOf(joins.a1_self)).toEqual([{ table: 'public.members', parent: 'public.orgs', column: 'org_id', by: 'insert', values: {}, raised: false, visible: false }]))
  test('조직을 볼 수 있으면 visible이다', async () =>
    expect(await waysOf(`${joins.a1_self} create policy all_orgs on orgs for select using (true);`)).toMatchObject([{ visible: true }]))

  test.each<[string, string, string[]]>([
    ['자기 행의 조직을 바꿈', joins.a7_move, ['update {}']],
    ['역할을 적고 들어감', joins.a8_admin, ['insert {}', 'insert! {"role":"admin"}']],
    ['승인 상태를 적고 들어감', joins.a11_status_free, ['insert {}', 'insert! {"status":"active"}']],
    ['회원으로만 들어감', joins.a18_memberonly_role, ['insert {}']],
    ['회원으로만 들어가고 관리자만 봄', joins.s5_memberrole, ['insert {}']],
    ['회원마다 조직이 하나', joins.a1_self.replace('primary key(org_id, user_id)', 'primary key(org_id, user_id), unique(user_id)'), ['insert {}']],
    ['역할에 기본값이 없음', joins.a8_admin.replace("role text not null default 'member'", 'role text not null'), ['insert {}', 'insert {"role":"admin"}']],
    ['정책이 구성원을 보지 않음', T() + SELF, []],
  ])('%s', async (_, sql, expected) => expect(await brief(sql)).toEqual(expected))

  test.each(['s1_adminadds', 's2_creator', 's3_invite', 's6_nojoin', 's7_public', 's8_trigger', 's9_movelocked'] as const)('%s: 들어가지 못한다', async (name) =>
    expect(await waysOf(joins[name])).toEqual([]))

  test('모두 같은 조직에 들어가면 시험하지 않는다', async () =>
    expect(await waysOf(`${joins.a1_self} create function same() returns trigger language plpgsql as $$ begin new.org_id := (select id from public.orgs order by id limit 1); return new; end $$;
      create trigger t before insert on members for each row execute function same();`)).toEqual([]))
})

async function run(sql: string) {
  const { findings, failures } = await scan(files(sql))
  expect(failures).toEqual([])
  return { findings, get: (id: string) => findings.find((f) => f.id === `rls/${id}`) }
}

describe('들어간 뒤의 판정', () => {
  test.each<[keyof typeof joins, string, string, 'high' | 'medium']>([
    ['a1_self', 'members', 'records', 'high'], ['a2_loggedin', 'members', 'records', 'high'], ['a5_fn', 'members', 'records', 'high'], ['a13_in', 'members', 'records', 'high'],
    ['a17_staff', 'org_staff', 'records', 'high'], ['a18_memberonly_role', 'members', 'records', 'high'], ['a9_admin_write', 'members', 'records', 'high'],
    ['a12_nosensitive', 'members', 'records', 'medium'], ['a15_chat', 'participants', 'messages', 'medium'],
  ])('%s: 확인 필요 하나', async (name, member, opened, severity) => {
    const { findings, get } = await run(joins[name])
    expect(findings.filter((f) => f.ruleId === 'rls/join').map((f) => f.id)).toEqual([`rls/join:public.${member}`])
    expect(get(`join:public.${member}`)).toMatchObject({ status: 'needs_review', severity, impact: expect.stringContaining(opened) })
    expect(get(`read:public.${opened}`)).toMatchObject({ status: 'passed', impact: expect.stringContaining(`자기 ${member} 행을 추가한 회원`) })
  })

  test('두 단계 아래의 파일과 구성원 목록도 함께 적는다', async () => {
    expect((await run(joins.a16_nested)).get('join:public.members')!.impact).toMatch(/files.*records/)
    expect((await run(joins.a19_roster)).get('join:public.members')!.impact).toContain('members')
  })

  test('쓰기까지 열리면 작업을 모두 적는다', async () => {
    const { get } = await run(joins.a6_write)
    expect(get('join:public.members')!.impact).toContain('records(읽기, 추가, 수정, 삭제)')
    expect(get('write:public.records')!.status).toBe('passed')
  })

  test.each(['a3_forall', 'a4_norls', 'a7_move', 'a14_profile'] as const)('%s: 지금 결과를 유지하고 원인을 더한다', async (name) => {
    const { get } = await run(joins[name])
    expect(get('read:public.records')!.status).toBe('needs_review')
    expect(get(`join:public.${name === 'a14_profile' ? 'profiles' : 'members'}`)!.status).toBe('needs_review')
  })

  test.each<[keyof typeof joins, string, string]>([
    ['a8_admin', 'read', 'role: admin'], ['a9_admin_write', 'write', 'role: admin'], ['a10_ownerdel', 'write', 'role: owner'], ['a11_status_free', 'read', 'status: active'],
  ])('%s: 권한을 적고 들어가면 재현됨', async (name, rule, value) => {
    const finding = (await run(joins[name])).get(`${rule}:public.records`)!
    expect(finding).toMatchObject({ status: 'reproduced', severity: 'high', title: expect.stringContaining(value) })
    expect(finding.title).toContain('members')
    expect(finding.impact).toContain('id를 알아야')
    expect(finding.fix?.sql).toBeUndefined()
    expect(finding.fix?.guidance).toContain('members')
    expect(finding.evidence[0]).toMatchObject({ kind: 'code', excerpt: expect.stringContaining('create policy j on members') })
  })

  test('권한을 적어야만 열리면 들어가기 알림을 따로 만들지 않는다', async () =>
    expect((await run(joins.a8_admin)).get('join:public.members')).toBeUndefined())

  test.each(['s1_adminadds', 's2_creator', 's3_invite', 's4_pending', 's5_memberrole', 's6_nojoin', 's7_public', 's8_trigger', 's9_movelocked'] as const)('%s: 새 알림이 없다', async (name) => {
    const { findings, get } = await run(joins[name])
    expect(findings.filter((f) => f.ruleId === 'rls/join')).toEqual([])
    expect(get('read:public.records')).toMatchObject({ status: 'passed', impact: '이 점검에서는 문제가 나오지 않았습니다.' })
  })

  test('원인 정책의 위치와, 조직을 볼 수 없다는 것을 적는다', async () => {
    const hidden = (await run(joins.a1_self)).get('join:public.members')!
    expect(hidden.evidence[0]).toMatchObject({ kind: 'code', excerpt: expect.stringContaining('create policy j on members') })
    expect(hidden.location?.file).toBe('01.sql')
    expect(hidden.impact).toContain('id를 알아야')
    expect((await run(`${joins.a1_self} create policy all_orgs on orgs for select using (true);`)).get('join:public.members')!.impact).not.toContain('id를 알아야')
  })

  test('들어가지 않아도 열리는 상태를 들어간 덕분으로 보지 않는다', async () => {
    const { get } = await run(`${joins.s5_memberrole.replace('body text', 'body text, published boolean not null default false')} create policy pub on records for select using (published);`)
    expect(get('read:public.records')!.status).toBe('needs_review')
    expect(get('join:public.members')).toBeUndefined()
  })

  test('들어간 회원에게 특정 상태의 행만 열리면 알린다', async () => {
    const { get } = await run(`${T().replace('body text', 'body text, published boolean not null default false')} ${SELF} ${READ().replace('using (', 'using (published and ')}`)
    expect(get('join:public.members')!.status).toBe('needs_review')
  })

  test('결제 완료로 적은 주문으로 유료 강의를 열면 재현됨', async () => {
    const { get } = await run(`create table courses(id uuid primary key default gen_random_uuid(), title text not null);
      create table orders(id uuid primary key default gen_random_uuid(), course_id uuid not null references courses, buyer_id uuid not null references auth.users, status text not null default 'pending' check (status in ('pending', 'paid')));
      create table lessons(id uuid primary key default gen_random_uuid(), course_id uuid not null references courses, teacher_id uuid not null references auth.users, phone text);
      alter table courses enable row level security; alter table orders enable row level security; alter table lessons enable row level security;
      create policy c on courses for select using (true); create policy o on orders for all using (buyer_id = auth.uid()) with check (buyer_id = auth.uid());
      create policy l on lessons for select using (exists (select 1 from orders o where o.course_id = lessons.course_id and o.buyer_id = auth.uid() and o.status = 'paid'));`)
    expect(get('read:public.lessons')).toMatchObject({ status: 'reproduced', title: expect.stringContaining('자기 orders 행을 추가해(status: paid)'), impact: expect.stringContaining('courses를 마음대로 골라') })
    expect(get('join:public.orders')).toBeUndefined()
  })

  test('공개 의도로 지정한 테이블의 읽기는 알리지 않는다', async () => {
    const { findings } = await scan(files(joins.a1_self), { publicTables: new Set(['public.records']) })
    expect(findings.filter((f) => f.ruleId === 'rls/join')).toEqual([])
  })

  test('이미 누구나 읽는 테이블은 다시 알리지 않는다', async () =>
    expect((await run(T() + SELF + READ() + 'create policy open on records for select using (true);')).get('join:public.members')).toBeUndefined())

  test('공개한 행은 특정 상태에서만, 들어간 회원에게는 늘 열린다', async () => {
    const { get } = await run(`${T(undefined).replace('body text', 'body text, published boolean not null default false')} ${SELF} ${READ()} create policy pub on records for select using (published);`)
    expect(get('read:public.records')!.status).toBe('needs_review')
    expect(get('join:public.members')!.status).toBe('needs_review')
  })

  test('권한을 적지 못하게 고치면 막히고 본인 접근은 유지된다', async () => {
    const { result } = await fixAndVerify(joins.a8_admin, 'records', "drop policy j on members; create policy j on members for insert with check (user_id = auth.uid() and role = 'member');")
    expect(result).toMatchObject({ fixed: true, attacksBlocked: true, ownerPreserved: true, newlyExposed: [] })
    expect((await fixAndVerify(joins.a8_admin, 'records', 'select 1;')).result.attacksBlocked).toBe(false)
  })
})
