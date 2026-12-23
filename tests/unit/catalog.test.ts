import { describe, expect, test } from 'vitest'
import { comparesOwner, readCatalog, sensitiveLabel } from '../../src/core/rls/catalog'
import { sharedDb } from '../helpers/db'

const shared = sharedDb()

const profiles = 'create table profiles(id uuid primary key references auth.users, name text);'
async function owner(table: string, sql: string) {
  await shared.db.exec(sql)
  return (await readCatalog(shared.db)).tables.find((t) => t.name === `public.${table}`)!.owner
}

describe('소유자 추론', () => {
  test('auth.users 직접 참조', async () =>
    expect(await owner('profiles', profiles)).toEqual({ column: 'id', source: 'fk' }))
  test('profiles를 거친 간접 참조', async () =>
    expect(await owner('posts', `${profiles} create table posts(id int primary key, author_id uuid references profiles(id))`))
      .toEqual({ column: 'author_id', source: 'fk' }))
  test('정책의 auth.uid() 비교', async () =>
    expect(await owner('t', `create table t(id int, writer uuid, user_id uuid);
      create policy p on t using ((select auth.uid()) = writer)`)).toEqual({ column: 'writer', source: 'policy' }))
  test('text 컬럼과 비교하는 정책', async () =>
    expect(await owner('t', `create table t(id int, writer text); create policy p on t using (auth.uid()::text = writer)`))
      .toEqual({ column: 'writer', source: 'policy' }))
  test('컬럼 이름', async () =>
    expect(await owner('t', 'create table t(id int, user_id uuid)')).toEqual({ column: 'user_id', source: 'name' }))
  test('후보가 둘이면 정책으로 좁힌다', async () =>
    expect(await owner('m', `create table m(id int, sender_id uuid references auth.users, receiver_id uuid references auth.users);
      create policy p on m for insert with check (sender_id = auth.uid())`)).toEqual({ column: 'sender_id', source: 'fk' }))
  test('후보가 둘이고 좁힐 수 없으면 null', async () =>
    expect(await owner('m', 'create table m(id int, sender_id uuid references auth.users, receiver_id uuid references auth.users)'))
      .toBeNull())
  test('하위 쿼리에 나온 다른 테이블의 컬럼은 소유자가 아니다', async () =>
    expect(await owner('docs', `create table members(team int, uid uuid); create table docs(id int, team int);
      create policy p on docs using (exists (select 1 from members where members.team = docs.team and members.uid = auth.uid()))`))
      .toBeNull())
})

test('정책 식에 소유자 비교가 있는지 확인한다', () => {
  expect(comparesOwner('(auth.uid() = user_id)', 'user_id')).toBe(true)
  expect(comparesOwner('("userId" = ( SELECT auth.uid() AS uid))', 'userId')).toBe(true)
  expect(comparesOwner('(auth.uid() IS NOT NULL)', 'user_id')).toBe(false)
  expect(comparesOwner('true', 'user_id')).toBe(false)
  expect(comparesOwner(null, 'user_id')).toBe(false)
})

test('컬럼, 키, RLS, 정책을 읽는다', async () => {
  await shared.db.exec(`create type mood as enum ('good', 'bad');
    create table "Order"(id int generated always as identity primary key, m mood not null, code text unique default 'x',
      price int check (price > 0));
    alter table "Order" enable row level security;
    create policy p on "Order" for update to authenticated using (true) with check (false);`)
  const table = (await readCatalog(shared.db)).tables[0]!
  expect(table).toMatchObject({
    name: 'public.Order', rlsEnabled: true, primaryKey: ['id'], uniques: [['code']],
    policies: [{ name: 'p', command: 'update', roles: ['authenticated'], permissive: true, using: 'true', check: 'false' }],
  })
  expect(table.columns).toMatchObject([
    { name: 'id', generated: true }, { name: 'm', notNull: true, enumValues: ['good', 'bad'] },
    { name: 'code', hasDefault: true }, { name: 'price', type: 'integer' },
  ])
  expect(table.checks).toHaveLength(1)
})

test('RLS를 우회하는 뷰와 함수를 찾는다', async () => {
  await shared.db.exec(`${profiles}
    create view v_open as select * from profiles;
    create view v_safe with (security_invoker = on) as select * from profiles;
    create view v_private as select * from profiles; revoke all on v_private from anon, authenticated;
    create function f_open() returns setof profiles language sql security definer as 'select * from profiles';
    create function f_invoker() returns int language sql as 'select 1';
    create function f_private() returns int language sql security definer as 'select 1';
    revoke execute on function f_private() from public;
    create function f_trigger() returns trigger language plpgsql security definer as 'begin return new; end';`)
  const catalog = await readCatalog(shared.db)
  expect(catalog.unsafeViews).toEqual(['public.v_open'])
  expect(catalog.definerFunctions).toEqual(['public.f_open'])
})

test.each([
  ['email', '이메일'], ['phone_number', '연락처'], ['phone', '연락처'], ['birthDate', '생년월일'], ['access_token', '토큰'],
  ['address', '주소'], ['연락처', '연락처'],
  ['title', null], ['body', null], ['created_at', null], ['token_count', null], ['email_verified', null],
])('민감 컬럼 %s → %s', (column, label) => expect(sensitiveLabel(column)).toBe(label))
