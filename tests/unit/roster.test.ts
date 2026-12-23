import { expect, test } from 'vitest'
import { scan } from '../../src/core/rls/scan'
import { files, fixAndVerify, statuses } from '../helpers/scan'

const rls = (t: string) => `alter table ${t} enable row level security;`
const managers = `create table property_managers(id uuid primary key references auth.users, name text); ${rls('property_managers')}
  create policy r on property_managers for select using (true);
  create table properties(id serial primary key, manager_id uuid not null references property_managers(id), address text); ${rls('properties')}`
const LEAK = 'create policy leak on properties for select using (manager_id in (select id from property_managers));'

test('명단을 읽는 정책이 누구에게나 열려 있으면 재현한다', async () => {
  expect(await statuses(managers + LEAK)).toMatchObject({ 'rls/read:properties': 'reproduced' })
  expect(await statuses(`create table shop_admins(user_id uuid primary key references auth.users); ${rls('shop_admins')}
    create policy r on shop_admins for select using (true);
    create table customers(id serial primary key, user_id uuid not null references auth.users, phone text); ${rls('customers')}
    create policy p on customers for select using (exists (select 1 from shop_admins where user_id is not null));`))
    .toMatchObject({ 'rls/read:customers': 'reproduced' })
})

test('명단에 있어야만 접근되면 통과로 숨기지 않고 확인 필요로 알린다', async () => {
  const { findings } = await scan(files(`${managers}
    create policy p on properties for select using (exists (select 1 from property_managers m where m.id = auth.uid()));`))
  expect(findings.find((f) => f.id === 'rls/read:public.properties')).toMatchObject({ status: 'passed', impact: expect.stringContaining('property_managers') })
  expect(findings.find((f) => f.id === 'rls/roster:public.property_managers')).toMatchObject({
    status: 'needs_review', impact: expect.stringContaining('properties') })
})

test('누구나 스스로 들어갈 수 있는 명단은 권한 명단이 아니다', async () =>
  expect(await statuses(`${managers} create policy j on property_managers for insert with check (auth.uid() = id);
    create policy p on properties for select using (exists (select 1 from property_managers m where m.id = auth.uid()));`))
    .toMatchObject({ 'rls/read:properties': 'reproduced' }))

test('다른 구멍이 남은 수정을 고쳐졌다고 하지 않는다', async () => {
  const { result } = await fixAndVerify(`${managers} ${LEAK} create policy open on properties for select using (true);`, 'properties',
    'drop policy open on properties; create policy own on properties for select using (auth.uid() = manager_id);')
  expect(result).toMatchObject({ fixed: false, attacksBlocked: false })
})

test('소유자를 명단에서 찾는 올바른 수정을 인정한다', async () => {
  const { result } = await fixAndVerify(`create table shop_managers(id uuid primary key default gen_random_uuid(), user_id uuid not null unique references auth.users);
    ${rls('shop_managers')} create policy own on shop_managers for select using (auth.uid() = user_id);
    create table shops(id serial primary key, manager_id uuid not null references shop_managers(id), phone text); ${rls('shops')}
    create policy open on shops using (true) with check (true);`, 'shops')
  expect(result).toMatchObject({ fixed: true, lostAccess: [] })
})

test('본인 접근이 관리자 권한 덕분에만 되면 유지된 것이 아니다', async () => {
  const { result } = await fixAndVerify(`create table admins(user_id uuid primary key references auth.users); ${rls('admins')}
    create policy own on admins for select using (auth.uid() = user_id);
    create table notes(id serial primary key, user_id uuid not null references auth.users, phone text); ${rls('notes')}
    create policy open on notes for select using (true);
    create policy adm on notes for select using (exists (select 1 from admins a where a.user_id = auth.uid()));`, 'notes', 'drop policy open on notes;')
  expect(result).toMatchObject({ fixed: false, attacksBlocked: true, lostAccess: ['select'] })
})

test('명단을 참조하는 행도 다른 사람 명의로 추가해 본다', async () =>
  expect(await statuses(`${managers} create policy i on properties for insert with check (true);`))
    .toMatchObject({ 'rls/insert:properties': 'reproduced' }))

test('회원 컬럼이 여럿이라 추측한 소유자로는 수정 SQL을 만들지 않는다', async () => {
  const { findings } = await scan(files(`create table orders(id serial primary key, customer_id uuid references auth.users on delete set null,
    courier_id uuid not null references auth.users, address text); ${rls('orders')} create policy p on orders using (true) with check (true);`))
  const finding = findings.find((f) => f.id === 'rls/read:public.orders')!
  expect(finding.status).toBe('reproduced')
  expect(finding.fix?.sql).toBeUndefined()
  expect(finding.fix?.guidance).toContain('customer_id')
})

test('회원 컬럼이 처리한 사람 하나뿐이고 필수이면 소유자로 본다', async () =>
  expect(await statuses('create table reviews(id serial primary key, reviewed_by uuid not null references auth.users, phone text);'))
    .toMatchObject({ 'rls/read:reviews': 'reproduced' }))

test('읽힌 행이 어느 회원의 것인지 알려준다', async () => {
  const { attacks } = await scan(files(`create table memos(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users, token text default gen_random_uuid());
    insert into memos(user_id) select id from auth.users;`))
  const read = attacks.find((a) => a.actor === 'anon' && a.operation === 'select')!
  expect([...read.who!].sort()).toEqual(['userA', 'userB'])
})
