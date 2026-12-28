import { describe, expect, test } from 'vitest'
import { scan } from '../../src/core/rls/scan'
import { files, fixAndVerify } from '../helpers/scan'
import { organizations } from '../helpers/organizations'

async function run(sql: string) {
  const result = await scan(files(sql))
  expect(result.failures).toEqual([])
  return { ...result, get: (id: string) => result.findings.find((f) => f.id === `rls/${id}`) }
}

describe('다른 조직에서만 권한이 있는 회원', () => {
  test.each<[keyof typeof organizations, string, string, string?]>([
    ['staff_self', 'read', 'reproduced'], ['staff_fn', 'read', 'reproduced'], ['staff_update', 'write', 'reproduced'], ['staff_insert', 'insert', 'reproduced'],
    ['staff_admin_self', 'read', 'reproduced'], ['member_admin_self', 'read', 'reproduced'], ['member_admin_insert', 'insert', 'reproduced'],
    ['noowner_staff', 'read', 'needs_review'],
    ['staff_none', 'read', 'passed', 'clinic_staff'], ['member_admin_none', 'read', 'passed', 'org_members'], ['profile_admin_none', 'read', 'passed', 'profiles'],
    ['join_any', 'read', 'passed'],
    ['member_self', 'read', 'reproduced'], ['member_none', 'read', 'reproduced'], ['owner_none', 'read', 'reproduced'], ['noowner_member', 'read', 'needs_review'], ['move_profile', 'read', 'needs_review'],
    ['safe_staff', 'read', 'passed'], ['safe_member', 'read', 'passed'], ['safe_admin', 'read', 'passed'], ['safe_staff_admin', 'read', 'passed'],
    ['safe_profile', 'read', 'passed'], ['safe_owner', 'read', 'passed'], ['safe_noowner', 'read', 'passed'], ['safe_site_admin', 'read', 'passed', 'admin_users'],
  ])('%s', async (name, rule, status, roster) => {
    const { get, findings } = await run(organizations[name].sql)
    expect(get(`${rule}:public.records`)!.status).toBe(status)
    expect(findings.filter((f) => f.ruleId === 'rls/roster').map((f) => f.id)).toEqual(roster ? [`rls/roster:public.${roster}`] : [])
  })
})

test('누가 어떤 역할로 접근했는지 적는다', async () => {
  const plain = (await run(organizations.staff_self.sql)).get('read:public.records')!
  expect(plain.title).toBe('다른 orgs에 속한 회원이 records에서 회원 2명의 연락처를 읽었습니다.')
  expect(plain.impact).toContain('clinic_staff에 다른 orgs의 회원으로 있는 사람도 접근했습니다')
  expect(plain.fix?.sql).toBeUndefined()
  expect(plain.fix?.guidance).toContain('org_id')
  expect((await run(organizations.member_admin_self.sql)).get('read:public.records')!.impact).toContain('role: admin')
})

test('조직을 보지 않는 명단은 다른 조직의 데이터에도 접근한다고 알린다', async () => {
  const { get } = await run(organizations.member_admin_none.sql)
  expect(get('roster:public.org_members')).toMatchObject({ status: 'needs_review', title: expect.stringContaining('다른 orgs'), impact: expect.stringContaining('role: admin') })
  expect(get('read:public.records')!.impact).toContain('org_members')
})

const TABLES = `create table orgs(id uuid primary key default gen_random_uuid(), name text);
  create table staff(org_id uuid not null references orgs, user_id uuid not null references auth.users, role text not null default 'member' check (role in ('member', 'admin')), primary key(org_id, user_id));
  alter table orgs enable row level security; alter table staff enable row level security;
  create policy me on staff for select using (user_id = auth.uid());`
const RECORDS = `create table records(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs, user_id uuid not null references auth.users, phone text); alter table records enable row level security;`
const mine = (extra: string) => `exists (select 1 from staff s where s.user_id = auth.uid() and ${extra})`

test('모두 같은 기본 조직에 들어가면 알리지 않는다', async () => {
  const { get } = await run(`${TABLES} ${RECORDS} insert into orgs(id) values ('00000000-0000-4000-8000-000000000001');
    create function same() returns trigger language plpgsql as $$ begin new.org_id := '00000000-0000-4000-8000-000000000001'; return new; end $$;
    create trigger t before insert on staff for each row execute function same(); create trigger r before insert on records for each row execute function same();
    create policy p on records for select using (${mine('s.org_id = records.org_id')});`)
  expect(get('read:public.records')!.status).toBe('passed')
})

test('CHECK가 역할 변경을 막아도 오류나 판정 불가가 되지 않는다', async () => {
  const { get } = await run(`${TABLES} ${RECORDS} alter table staff add constraint never check (role <> 'admin');
    create policy p on records for select using (${mine("s.org_id = org_id and s.role = 'admin'")});`)
  expect(get('read:public.records')!.status).toBe('passed')
})

test('팀을 거쳐 이어지는 기록도 시험한다', async () => {
  const { get } = await run(`${TABLES} create table teams(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs); alter table teams enable row level security;
    create table records(id uuid primary key default gen_random_uuid(), team_id uuid not null references teams, user_id uuid not null references auth.users, phone text); alter table records enable row level security;
    create policy p on records for select using (${mine('s.org_id = s.org_id')});`)
  expect(get('read:public.records')!.status).toBe('reproduced')
})

test('같은 조직이면 명단을 보는 올바른 정책은 통과한다', async () => {
  const { get } = await run(`${TABLES} create function is_staff(o uuid) returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.staff where org_id = o and user_id = auth.uid()) $$;
    create policy p on staff for select using (is_staff(org_id));`)
  expect(get('read:public.staff')!.status).toBe('passed')
})

test('조직을 하나만 둘 수 있으면 지금과 같다', async () => {
  const { get } = await run(`${TABLES} ${RECORDS} create unique index one on orgs ((true)); create policy p on records for select using (${mine('s.org_id = records.org_id')});`)
  expect(get('read:public.records')!.status).toBe('passed')
})

const SELF = organizations.staff_self.sql
test('조직을 올바르게 비교하면 고쳐진 것이다', async () => {
  const { result } = await fixAndVerify(SELF, 'records', `drop policy t on records; create policy t on records for select using (exists (select 1 from clinic_staff m where m.user_id = auth.uid() and m.org_id = records.org_id));`)
  expect(result).toMatchObject({ fixed: true, attacksBlocked: true, ownerPreserved: true, newlyExposed: [] })
})

test('다른 원인만 고치고 이 구멍을 남기면 고쳐지지 않은 것이다', async () => {
  const { fix, result } = await fixAndVerify(`${SELF} create policy open on records for select using (true);`, 'records')
  expect(fix?.sql).toContain('drop policy if exists "open"')
  expect(result).toMatchObject({ fixed: false, attacksBlocked: false })
})

test('다른 조직의 회원에게만 되던 접근이 모두에게 열리면 새로 열린 것이다', async () => {
  const { result } = await fixAndVerify(`${SELF} create policy bad on records for insert with check (true);`, 'records', 'drop policy bad on records; create policy open on records for select using (true);')
  expect(result.newlyExposed).toContainEqual({ actor: 'userB', operation: 'select' })
})
