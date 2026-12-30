import { describe, expect, test } from 'vitest'
import { scan, type ScanResult } from '../../src/core/rls/scan'
import type { Finding } from '../../src/core/rls/types'
import { files, fixAndVerify } from '../helpers/scan'

const ROLE = `role text not null default 'member' check (role in ('member', 'admin'))`
const base = (column = ROLE) => `create table profiles(id uuid primary key references auth.users on delete cascade, name text, phone text, ${column});
  alter table profiles enable row level security; create policy r on profiles for select using (id = auth.uid());
  create table passes(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users, phone text, status text not null default 'draft');
  alter table passes enable row level security; create policy own on passes for all using (user_id = auth.uid());`
const SELF = 'create policy edit_self on profiles for update using (id = auth.uid()) with check (id = auth.uid());'
const JOIN = 'create policy join_self on profiles for insert with check (id = auth.uid());'
const trusted = (condition: string) => `create policy trusted on passes for all to authenticated using (${condition});`
const mine = (condition: string) => `exists (select 1 from profiles p where p.id = auth.uid() and ${condition})`
const ADMIN = mine(`p.role = 'admin'`)
const onUpdate = (body: string) => `create function g() returns trigger language plpgsql as $$ begin ${body} return new; end $$;
  create trigger g before update on profiles for each row execute function g();`
const AUTO = `create function hn() returns trigger language plpgsql security definer as $$ begin insert into public.profiles(id) values (new.id); return new; end $$;
  create trigger t after insert on auth.users for each row execute function hn();`

const [OPEN, PASS] = [['reproduced', 'reproduced', 'reproduced'], ['passed', 'passed', 'passed']]
const UNCLEAR = ['needs_review', 'needs_review', 'needs_review']
const get = (result: ScanResult, id: string): Finding => result.findings.find((f) => f.id === id)!
const statuses = (result: ScanResult, name: string) => ['read', 'write', 'insert'].map((rule) => get(result, `rls/${rule}:public.${name}`).status)
async function run(sql: string) {
  const result = await scan(files(sql))
  expect(result.failures).toEqual([])
  return result
}

describe('자기 행을 바꿔 권한을 얻는 형태', () => {
  test.each<[string, string, string[]]>([
    ['subquery', base() + SELF + trusted(ADMIN), OPEN],
    ['definer', `${base()}${SELF} create function f() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin') $$; ${trusted('f()')}`, OPEN],
    ['returns_role', `${base()}${SELF} create function f() returns text language sql stable security definer as $$ select role from public.profiles where id = auth.uid() $$; ${trusted(`f() = 'admin'`)}`, OPEN],
    ['bool', base('is_admin boolean not null default false') + SELF + trusted(mine('p.is_admin')), OPEN],
    ['two', base(`${ROLE}, approved boolean not null default false`) + SELF + trusted(mine(`p.role = 'admin' and p.approved`)), OPEN],
    ['either', `${base(`${ROLE}, approved boolean not null default false`)}${SELF}${trusted(mine(`(p.role = 'admin' or p.approved)`))}
      revoke update on profiles from anon, authenticated; grant update (name, role) on profiles to authenticated;`, OPEN],
    ['insert_own', base() + JOIN + trusted(ADMIN), OPEN],
    ['enum', `create type level as enum ('basic', 'vip'); ${base(`tier level not null default 'basic'`)}${SELF}${trusted(mine(`p.tier > 'basic'`))}`, OPEN],
    ['touch', base('is_admin boolean not null default false, updated_at timestamptz') + SELF + trusted(mine('p.is_admin')) + onUpdate('new.updated_at := now();'), OPEN],
    ['state', base() + SELF + trusted(`${ADMIN} and status = 'review'`), UNCLEAR],
    ['tenant', `${base('team_id uuid default gen_random_uuid()')}${SELF} alter table passes add team_id uuid not null default gen_random_uuid();
      ${trusted('team_id = (select p.team_id from profiles p where p.id = auth.uid())')}`, UNCLEAR],
    ['no_update', base() + trusted(ADMIN), PASS],
    ['col_grant', `${base()}${SELF}${trusted(ADMIN)} revoke update on profiles from anon, authenticated; grant update (name, phone) on profiles to authenticated;`, PASS],
    ['trigger', base() + SELF + trusted(ADMIN) + onUpdate(`if current_user = 'authenticated' then new.role := old.role; end if;`), PASS],
    ['with_check', `${base()} create policy u on profiles for update using (id = auth.uid()) with check (id = auth.uid() and role = 'member'); ${trusted(ADMIN)}`, PASS],
    ['insert_auto', base() + AUTO + JOIN + trusted(ADMIN), PASS],
    ['mine', base() + SELF + trusted(`${ADMIN} and user_id = auth.uid()`), PASS],
  ])('%s', async (_name, sql, expected) => expect(statuses(await run(sql), 'passes')).toEqual(expected))
})

test('무엇을 바꿨는지와 원인 정책을 보여준다', async () => {
  const result = await run(base() + SELF + trusted(ADMIN))
  const read = get(result, 'rls/read:public.passes')
  expect(read).toMatchObject({ severity: 'high', title: '다른 회원이 자기 profiles 행을 바꿔(role: admin) passes에서 회원 2명의 연락처를 읽었습니다.' })
  expect(read.impact).toContain('profiles의 role 값은 회원이 스스로 바꿀 수 있습니다.')
  expect(read.evidence[0]).toMatchObject({ kind: 'code', excerpt: expect.stringContaining('create policy edit_self') })
  expect(result.attacks.filter((a) => a.promoted && a.actor !== 'userB')).toEqual([])
})

test('자기 행을 추가하며 권한을 얻으면 추가 정책을 원인으로 보여준다', async () => {
  const read = get(await run(base() + JOIN + trusted(ADMIN)), 'rls/read:public.passes')
  expect(read.title).toContain('자기 profiles 행을 추가해(role: admin)')
  expect(read.evidence[0]).toMatchObject({ kind: 'code', excerpt: expect.stringContaining('create policy join_self') })
})

test('권한을 적어 둔 테이블 자신도 뚫린 것으로 알린다', async () => {
  const result = await run(`${base()}${SELF} create function is_admin() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;
    create policy admins on profiles for select using (id = auth.uid() or is_admin());`)
  expect(statuses(result, 'profiles')).toEqual(['reproduced', 'passed', 'passed'])
})

test('주인 없는 데이터는 확인 필요까지만 알리고, 공개해도 된다고 하지 않는다', async () => {
  const read = get(await run(`${base('is_premium boolean not null default false')}${SELF} create table lessons(id serial primary key, body text);
    alter table lessons enable row level security; create policy p on lessons for select to authenticated using (${mine('p.is_premium')});`), 'rls/read:public.lessons')
  expect(read).toMatchObject({ status: 'needs_review', severity: 'high' })
  expect(read.title).toContain('is_premium: true')
  expect(read.impact).not.toContain('정상입니다')
})

test('넣을 값을 모르면 무엇을 시험하지 못했는지 적는다', async () => {
  const read = get(await run(`${base('team_id uuid default gen_random_uuid()')}${SELF} alter table passes add team_id uuid not null default gen_random_uuid();
    ${trusted('team_id = (select p.team_id from profiles p where p.id = auth.uid())')}`), 'rls/read:public.passes')
  expect(read).toMatchObject({ severity: 'medium', impact: expect.stringContaining('profiles') })
  expect(read.impact).toContain('team_id')
})

test('권한과 무관한 컬럼을 바꿀 수 있는 것은 알리지 않는다', async () => {
  const result = await run(`${base('is_public boolean not null default false')}${SELF} create policy shown on profiles for select using (is_public);
    create policy team on passes for select using (${mine('true')} and user_id = auth.uid());`)
  expect(statuses(result, 'passes')).toEqual(PASS)
  expect(result.attacks.some((a) => a.promoted)).toBe(false)
})

describe('수정안과 재검증', () => {
  const LOCK = 'revoke update on "public"."profiles" from anon, authenticated;'

  test('회원이 권한 컬럼만 고치지 못하게 한다', async () => {
    const { fix, result } = await fixAndVerify(base() + SELF + trusted(ADMIN), 'passes')
    expect(fix!.sql).toBe(`${LOCK}\ngrant update ("id", "name", "phone") on "public"."profiles" to authenticated;`)
    expect(fix!.guidance).toContain('서버')
    expect(fix!.guidance).toContain('컬럼을 더하면')
    expect(result).toMatchObject({ fixed: true, attacksBlocked: true, lostAccess: [], newlyExposed: [] })
    expect(result.after.every((a) => a.table === 'public.passes')).toBe(true)
  })

  test('추가할 때도 권한 컬럼만 막는다', async () => {
    const { fix, result } = await fixAndVerify(base() + JOIN + trusted(ADMIN), 'passes')
    expect(fix!.sql).toBe('revoke insert on "public"."profiles" from anon, authenticated;\ngrant insert ("id", "name", "phone") on "public"."profiles" to authenticated;')
    expect(result.fixed).toBe(true)
  })

  test('수정과 추가가 모두 열려 있으면 둘 다 막는다', async () => {
    const { fix, result } = await fixAndVerify(base() + SELF + JOIN + trusted(ADMIN), 'passes')
    expect(fix!.sql).toContain('grant update (')
    expect(fix!.sql).toContain('grant insert (')
    expect(result.fixed).toBe(true)
  })

  test('기본값이 없는 권한 컬럼은 막으면 가입할 수 없으므로 SQL 없이 안내한다', async () => {
    const { findings } = await scan(files(base('role text not null') + JOIN + trusted(ADMIN)))
    const { status, fix } = findings.find((f) => f.id === 'rls/read:public.passes')!
    expect(status).toBe('reproduced')
    expect(fix!.sql).toBeUndefined()
    expect(fix!.guidance).toContain('기본값')
  })

  test('권한을 적어 둔 테이블을 본인이 쓰지 못하게 되면 고쳐졌다고 하지 않는다', async () => {
    const { result } = await fixAndVerify(base() + SELF + trusted(ADMIN), 'passes', LOCK)
    expect(result).toMatchObject({ fixed: false, attacksBlocked: true, ownerPreserved: false, lostAccess: ['update'] })
  })

  test('원인을 두고 엉뚱한 정책을 고치면 고쳐졌다고 하지 않는다', async () => {
    const { result } = await fixAndVerify(base() + SELF + trusted(ADMIN), 'passes', 'drop policy own on passes; create policy own on passes for all using (user_id = auth.uid());')
    expect(result).toMatchObject({ fixed: false, attacksBlocked: false })
  })

  test('권한을 올려야 하던 접근이 그냥 되면 새로 열린 것이다', async () => {
    const { result } = await fixAndVerify(base() + SELF + trusted(ADMIN), 'passes', 'create policy open on passes for select using (true);')
    expect(result.newlyExposed).toContainEqual({ actor: 'userB', operation: 'select' })
  })

  test('다른 원인이 함께 있으면 둘 다 고친다', async () => {
    const { before, result } = await fixAndVerify(`${base()}${SELF}${trusted(ADMIN)} create policy open on passes for update using (true) with check (true); create policy seen on passes for select using (true);`, 'passes')
    const sql = before.findings.find((f) => f.id === 'rls/write:public.passes')!.fix!.sql!
    expect(sql).toContain('drop policy if exists "open"')
    expect(sql).toContain('grant update ("id", "name", "phone")')
    expect(result.fixed).toBe(true)
  })
})

describe('팀마다 나뉜 앱', () => {
  const app = (role: string, check: string) => `create table teams(id uuid primary key default gen_random_uuid(), name text);
    create table staff_users(id uuid primary key references auth.users, team_id uuid not null references teams, role text not null default '${role}' check (role in ('member', 'owner')));
    create table visits(id uuid primary key default gen_random_uuid(), team_id uuid not null references teams, phone text);
    alter table staff_users enable row level security; alter table visits enable row level security;
    create function my_team() returns uuid language sql stable security definer set search_path = public as $$ select team_id from public.staff_users where id = auth.uid() $$;
    create function is_owner() returns boolean language sql stable security definer set search_path = public as $$ select exists(select 1 from public.staff_users where id = auth.uid() and role = 'owner') $$;
    create policy r on staff_users for select using (id = auth.uid()); create policy u on staff_users for update using (id = auth.uid()) with check (${check});
    create policy v on visits for all using (team_id = my_team() and is_owner()) with check (team_id = my_team() and is_owner());`

  test('다른 팀으로 옮기지 못하고 이미 권한이 있으면 알리지 않는다', async () =>
    expect(statuses(await run(app('owner', 'id = auth.uid() and team_id = my_team()')), 'visits')).toEqual(PASS))

  test.each([['owner', PASS], ['member', UNCLEAR]])('지금 값(%s)으로 이미 통과하는 조건은 알리지 않는다', async (role, expected) => {
    const sql = app(role, 'id = auth.uid() and team_id = my_team()').replace('team_id uuid not null references teams, role', 'team_id uuid not null references teams, room_id uuid default gen_random_uuid(), role')
      .replace('team_id uuid not null references teams, phone', 'team_id uuid not null references teams, room_id uuid default gen_random_uuid(), phone')
      .replace(/create policy v[\s\S]*/, () => `create function my_role() returns text language sql stable security definer set search_path = public as $$ select role from public.staff_users where id = auth.uid() $$;
        create function my_room() returns uuid language sql stable security definer set search_path = public as $$ select room_id from public.staff_users where id = auth.uid() $$;
        create policy v on visits for all using (team_id = my_team() and (my_role() <> 'member' or room_id = my_room()));`)
    expect(statuses(await run(sql), 'visits')).toEqual(expected)
  })

  test('다른 팀으로 옮길 수 있으면 알린다', async () => {
    const result = await run(app('owner', 'id = auth.uid()'))
    expect(statuses(result, 'visits')).toEqual(UNCLEAR)
    expect(get(result, 'rls/read:public.visits').impact).toContain('staff_users 행의 team_id 값')
  })

  test('자기 팀 안에서 권한을 올릴 수 있으면 알린다', async () => {
    const result = await run(app('member', 'id = auth.uid() and team_id = my_team()'))
    expect(statuses(result, 'visits')).toEqual(UNCLEAR)
    expect(get(result, 'rls/read:public.visits').impact).toContain('staff_users 행의 role 값')
  })
})

describe('조직을 만들어 이미 가진 권한', () => {
  /** 조직을 만들면 소유자가 된다. update는 구성원의 역할을 바꾸는 정책 */
  const org = (update: string, role = "role text not null default 'staff' check (role in ('owner','manager','staff'))") => `create table orgs(id uuid primary key default gen_random_uuid(), created_by uuid not null references auth.users);
    create table org_members(org_id uuid not null references orgs, user_id uuid not null references auth.users, ${role}, primary key(org_id, user_id));
    create table wages(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs, user_id uuid not null references auth.users, phone text);
    create schema private; create function private.has_role(o uuid, variadic r text[]) returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.org_members m where m.org_id = o and m.user_id = auth.uid() and m.role = any (r)) $$;
    grant usage on schema private to authenticated;
    create function private.add_owner() returns trigger language plpgsql security definer set search_path = '' as $$ begin insert into public.org_members values (new.id, new.created_by, 'owner'); return new; end $$;
    create trigger t after insert on orgs for each row execute function private.add_owner();
    alter table orgs enable row level security; alter table org_members enable row level security; alter table wages enable row level security;
    create policy s on org_members for select using (user_id = auth.uid()); create policy u on org_members for update using (${update});
    create policy w on wages for select using (user_id = auth.uid() or private.has_role(org_id, 'owner', 'manager'));`

  test('소유자만 역할을 바꿀 수 있으면 알리지 않는다', async () => {
    const { findings, failures } = await scan(files(org("private.has_role(org_id, 'owner')")))
    expect(failures).toEqual([])
    expect(findings.filter((f) => f.status !== 'passed' && f.ruleId !== 'rls/no-policy')).toEqual([])
  })

  test('자기 역할을 정말 바꿀 수 있으면 계속 알린다', async () => {
    const { findings } = await scan(files(org('user_id = auth.uid()')))
    expect(findings.find((f) => f.id === 'rls/read:public.wages')).toMatchObject({ status: 'needs_review', impact: expect.stringMatching(/자기 org_members 행의 .*role 값을 스스로/) })
  })
})
