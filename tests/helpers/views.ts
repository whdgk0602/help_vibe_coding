const U = 'uuid not null references auth.users'
const table = (policy = 'create policy o on clients for all using (user_id = auth.uid());') => `create table clients(id uuid primary key default gen_random_uuid(), user_id ${U}, name text, phone text, status text not null default 'draft' check (status in ('draft','published')), created_at timestamptz not null default now()); alter table clients enable row level security; ${policy} `
const T = table()
const ORDERS = `create table orders(id uuid primary key default gen_random_uuid(), client_id uuid not null references clients, user_id ${U}, total int); alter table orders enable row level security; create policy oo on orders for all using (user_id = auth.uid()); `
const PRIVATE = 'create schema private; '
const READ_ONLY = ' revoke insert, update, delete on v from anon, authenticated;'
const REVIEW = ['needs_review', 'low'] as const
const LEAK = ['reproduced', 'high'] as const
const PASS = ['passed', undefined] as const

type Expected = readonly [string, string | undefined] | null

/** 뷰 v의 모양과 rls/view의 기대 결과. null이면 알리지 않는다. */
export const views: Record<string, [string, Expected]> = {
  leak_all: [`${T}create view v as select * from clients;`, LEAK],
  leak_join: [`${T}${ORDERS}create view v as select c.id, c.name, c.phone, sum(o.total) as total from clients c left join orders o on o.client_id = c.id group by c.id;`, LEAK],
  leak_renamed: [`${T}create view v as select id, phone as contact from clients;${READ_ONLY}`, LEAK],
  leak_json: [`${T}create view v as select id, jsonb_build_object('tel', phone) as info from clients;${READ_ONLY}`, LEAK],
  leak_auth_users: [`${T}create view v as select id, email from auth.users;`, LEAK],
  leak_logged_in: [`${T}create view v as select * from clients where auth.uid() is not null;`, LEAK],
  leak_members_only: [`${T}create view v as select * from clients; revoke all on v from anon;`, LEAK],
  leak_read_only: [`${T}create view v as select * from clients;${READ_ONLY}`, LEAK],
  leak_materialized: [`${T}create materialized view v as select id, name, phone from clients;`, LEAK],
  leak_nested: [`${T}${PRIVATE}create view private.x as select * from clients; create view v as select * from private.x;`, LEAK],
  /** 바깥 뷰는 security_invoker지만 안쪽 뷰가 샌다. */
  leak_inner: [`${T}${PRIVATE}grant usage on schema private to anon, authenticated; create view private.x as select * from clients; grant select on private.x to anon, authenticated; create view v with (security_invoker = on) as select * from private.x;`, LEAK],
  leak_state: [`${T}create view v as select id, phone from clients where status = 'published';`, ['needs_review', 'high']],
  leak_own_or_state: [`${T}create view v as select id, phone from clients where user_id = auth.uid() or status = 'published';`, ['needs_review', 'high']],
  name_state: [`${T}create view v as select id, name from clients where status = 'published';${READ_ONLY}`, REVIEW],
  /** 원본 테이블부터 열려 있다. 테이블 쪽에서 알린다. */
  open_table: [`create table clients(id uuid primary key default gen_random_uuid(), user_id ${U}, name text, phone text); create view v as select * from clients;`, REVIEW],

  delete_by_name: [`${T}create view v as select id, name from clients;`, LEAK],
  delete_masked: [`${T}create view v as select id, left(phone, 3) || '-****' as phone from clients;`, LEAK],
  /** 본인 것만 보이지만 남의 이름으로 추가할 수 있다. */
  insert_through_own: [`${T}create view v as select * from clients where user_id = auth.uid();`, ['reproduced', 'medium']],

  name_only: [`${T}create view v as select id, name from clients;${READ_ONLY}`, REVIEW],
  count_only: [`${T}create view v as select count(*) as n from clients;`, REVIEW],
  masked: [`${T}create view v as select id, left(phone, 3) || '-****' as phone from clients;${READ_ONLY}`, REVIEW],
  has_phone: [`${T}create view v as select id, (phone is not null) as has_phone from clients;${READ_ONLY}`, REVIEW],
  /** 읽을 때마다 값이 바뀌어 비교할 수 없다. */
  clock: [`${T}create view v as select id, phone, clock_timestamp() as at from clients where user_id = auth.uid();${READ_ONLY}`, REVIEW],
  public_table: [`${table('create policy o on clients for select using (true);')}create view v as select id, name from clients;${READ_ONLY}`, REVIEW],
  catalog: [`create table products(id int primary key, title text); alter table products enable row level security; create policy p on products for select using (true); create view v as select * from products;${READ_ONLY}`, REVIEW],
  empty: [`${T}create view v as select id, phone from clients where length(name) > 500;`, REVIEW],
  /** 본인 것이 보여도, 시험하지 못한 갈래가 있으면 통과가 아니다. */
  own_or_unknown: [`${T}create view v as select id, phone from clients where user_id = auth.uid() or length(name) > 500;${READ_ONLY}`, REVIEW],
  admin_only: [`${T}create view v as select * from clients where (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin';${READ_ONLY}`, REVIEW],

  /** 본인 행만 보이지만, 부르는 함수가 남의 값을 돌려준다. 함수 안은 비교하지 못한다. */
  own_with_function: [`${T}${PRIVATE}grant usage on schema private to anon, authenticated; create function private.f(i uuid) returns text language sql security definer as $$ select string_agg(phone, ',') from public.clients $$; create view v as select id, private.f(id) as x from clients where user_id = auth.uid();${READ_ONLY}`, LEAK],
  /** security_invoker를 켜지 않은 뷰가 부르는 함수 */
  own_function_only: [`${T}${PRIVATE}grant usage on schema private to anon, authenticated; create function private.f() returns setof public.clients language sql security definer as $$ select * from public.clients $$; create view v as select * from private.f();`, LEAK],
  own_function_helper: [`${T}${PRIVATE}grant usage on schema private to anon, authenticated; create function private.mine(i uuid) returns boolean language sql security definer as $$ select exists(select 1 from public.clients where id = i and user_id = auth.uid()) $$; create view v as select * from clients where private.mine(id);${READ_ONLY}`, REVIEW],
  own_function_ids: [`${T}${PRIVATE}grant usage on schema private to anon, authenticated; create function private.ids() returns setof uuid language sql security definer as $$ select id from public.clients where user_id = auth.uid() $$; create view v as select id, phone from clients where id in (select private.ids());${READ_ONLY}`, REVIEW],

  own: [`${T}create view v as select id, name, phone from clients where user_id = auth.uid();`, PASS],
  own_check: [`${T}create view v as select * from clients where user_id = auth.uid() with check option;`, PASS],
  own_join: [`${T}${ORDERS}create view v as select c.name, c.phone, o.total from clients c join orders o on o.client_id = c.id where o.user_id = auth.uid();`, PASS],
  own_count: [`${T}create view v as select user_id, count(*) as n from clients where user_id = auth.uid() group by user_id;`, PASS],
  own_now: [`${T}create view v as select id, phone, now() - created_at as age from clients where user_id = auth.uid();`, PASS],
  own_state: [`${T}create view v as select id, phone from clients where user_id = auth.uid() and status = 'published';`, PASS],

  /** security_invoker를 켰지만 안에서 부르는 함수가 샌다. */
  leak_function: [`${T}${PRIVATE}grant usage on schema private to anon, authenticated; create function private.f() returns setof public.clients language sql security definer as $$ select * from public.clients $$; create view v with (security_invoker = on) as select * from private.f();`, LEAK],
  /** 본인인지 묻는 함수를 부르는 정상 뷰 */
  function_helper: [`${T}${PRIVATE}grant usage on schema private to anon, authenticated; create function private.mine(i uuid) returns boolean language sql security definer as $$ select exists(select 1 from public.clients where id = i and user_id = auth.uid()) $$; create view v with (security_invoker = on) as select * from clients where private.mine(id);`, null],
  /** 함수가 보는 명단에는 정책이 없어, 함수의 권한을 바꾸면 B는 자기 것도 못 본다. */
  function_team: [`${T}${PRIVATE}grant usage on schema private to anon, authenticated; create table staff(user_id uuid primary key references auth.users, phone text); alter table staff enable row level security; create function private.me() returns setof public.staff language sql security definer as $$ select * from public.staff where user_id = auth.uid() $$; create view v with (security_invoker = on) as select * from private.me();`, null],
  function_roster: [`${T}${PRIVATE}grant usage on schema private to anon, authenticated; create table admin_users(id serial primary key, user_id uuid not null unique references auth.users); alter table admin_users enable row level security; create function private.all() returns setof public.clients language sql security definer as $$ select * from public.clients where exists(select 1 from public.admin_users where user_id = auth.uid()) $$; create view v with (security_invoker = on) as select * from private.all();`, null],

  revoked: [`${T}create view v as select * from clients; revoke all on v from anon, authenticated;`, null],
  invoker: [`${T}create view v with (security_invoker = on) as select * from clients;`, null],
}

export { ORDERS, T, table }
