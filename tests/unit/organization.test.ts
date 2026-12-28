import { expect, test } from 'vitest'
import { readCatalog } from '../../src/core/rls/catalog'
import { membershipsFor } from '../../src/core/rls/organization'
import { seed } from '../../src/core/rls/seed'
import { sharedDb } from '../helpers/db'
import { organizations } from '../helpers/organizations'

const shared = sharedDb()
async function read(sql: string, table = 'records') {
  await shared.db.exec(sql)
  const catalog = await readCatalog(shared.db)
  const seeded = await seed(shared.db, catalog)
  return membershipsFor(catalog.tables.find((t) => t.name === `public.${table}`)!, 'select', catalog, seeded)
    .map(({ table, organization, roles, compares }) => ({ table: table.replace('public.', ''), organization: organization.replace('public.', ''), roles, compares }))
}
const admin = [{ role: 'admin' }]

test.each<[keyof typeof organizations, object[]]>([
  ['staff_self', [{ table: 'clinic_staff', organization: 'orgs', roles: [], compares: true }]],
  ['staff_fn', [{ table: 'clinic_staff', organization: 'orgs', roles: [], compares: true }]],
  ['staff_none', [{ table: 'clinic_staff', organization: 'orgs', roles: [], compares: false }]],
  ['member_admin_self', [{ table: 'org_members', organization: 'orgs', roles: admin, compares: true }]],
  ['profile_admin_none', [{ table: 'profiles', organization: 'orgs', roles: admin, compares: false }]],
  ['safe_site_admin', []],
  ['safe_owner', []],
])('%s', async (name, expected) => expect(await read(organizations[name].sql)).toEqual(expected))

const TABLES = `create table orgs(id uuid primary key default gen_random_uuid(), name text);
  create table staff(org_id uuid not null references orgs, user_id uuid not null references auth.users, role text not null default 'member' check (role in ('member', 'admin')), primary key(org_id, user_id));
  alter table orgs enable row level security; alter table staff enable row level security;`
const RECORDS = `create table records(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs, user_id uuid not null references auth.users, phone text); alter table records enable row level security;`

test('팀을 거쳐 조직에 이어지는 기록도 찾는다', async () =>
  expect(await read(`${TABLES} create table teams(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs);
    create table records(id uuid primary key default gen_random_uuid(), team_id uuid not null references teams, user_id uuid not null references auth.users); alter table records enable row level security;
    create policy p on records for select using (exists (select 1 from staff s join teams t on t.org_id = s.org_id where s.user_id = auth.uid()));`))
    .toEqual([{ table: 'staff', organization: 'orgs', roles: [], compares: true }]))

test('조직 테이블 자체도 찾는다', async () =>
  expect(await read(`${TABLES} create policy p on orgs for select using (exists (select 1 from staff s where s.user_id = auth.uid() and s.org_id = org_id));`, 'orgs'))
    .toEqual([{ table: 'staff', organization: 'orgs', roles: [], compares: true }]))

test('A와 B의 조직이 같으면 찾지 않는다', async () =>
  expect(await read(`${TABLES} ${RECORDS} create function same() returns trigger language plpgsql as $$ begin new.org_id := (select id from public.orgs order by id limit 1); return new; end $$;
    create trigger t before insert on staff for each row execute function same(); create trigger r before insert on records for each row execute function same();
    create policy p on records for select using (exists (select 1 from staff s where s.user_id = auth.uid() and s.org_id = org_id));`)).toEqual([]))

test('원래 있던 팀에 속해 조직을 알 수 없으면 찾지 않는다', async () =>
  expect(await read(`${TABLES} create table teams(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs);
    insert into orgs(id) values ('00000000-0000-4000-8000-000000000001'); insert into teams(id, org_id) values ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001');
    create table records(id uuid primary key default gen_random_uuid(), team_id uuid not null references teams, user_id uuid not null references auth.users); alter table records enable row level security;
    create function same() returns trigger language plpgsql as $$ begin new.team_id := '00000000-0000-4000-8000-000000000002'; return new; end $$;
    create trigger r before insert on records for each row execute function same();
    create policy p on records for select using (exists (select 1 from staff s where s.user_id = auth.uid() and s.org_id = s.org_id));`)).toEqual([]))

test('다른 조직을 보도록 따로 허용한 갈래가 있으면 조직을 비교한 것으로 보지 않는다', async () => {
  const branch = (extra: string) => `exists (select 1 from staff s where s.user_id = auth.uid() and ${extra})`
  expect((await read(`${TABLES} ${RECORDS} create policy p on records for select using (${branch('s.org_id = records.org_id')} or ${branch("s.role = 'admin'")});`))[0]).toMatchObject({ compares: false, roles: admin })
})

test('식 안에서 역할로 예외를 둔 것도 비교한 것으로 보지 않는다', async () =>
  expect((await read(`${TABLES} ${RECORDS} create policy p on records for select using (exists (select 1 from staff s where s.user_id = auth.uid() and (s.org_id = records.org_id or s.role = 'admin')));`))[0]).toMatchObject({ compares: false }))
