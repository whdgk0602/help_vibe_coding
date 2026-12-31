const U = 'uuid not null references auth.users'
export const TABLES = `create table clients(id uuid primary key default gen_random_uuid(), user_id ${U}, name text not null, phone text, likes int not null default 0); alter table clients enable row level security; create policy o on clients for all using (user_id = auth.uid());
create table members(id uuid primary key references auth.users, role text not null default 'user' check (role in ('user','admin'))); alter table members enable row level security; create policy m on members for select using (id = auth.uid());
create table notices(id uuid primary key default gen_random_uuid(), user_id ${U}, body text not null); alter table notices enable row level security; create policy n on notices for select using (user_id = auth.uid());
create table groups(id uuid primary key default gen_random_uuid(), name text not null, invite_code text not null);
create table group_members(group_id uuid not null references groups, user_id ${U}, primary key(group_id, user_id)); alter table groups enable row level security; alter table group_members enable row level security;
create policy gm on group_members for select using (user_id = auth.uid()); create policy g on groups for select using (exists (select 1 from group_members m where m.group_id = id and m.user_id = auth.uid()));
create table admin_users(id serial primary key, user_id ${U} unique); alter table admin_users enable row level security;
create schema private; grant usage on schema private to anon, authenticated;
`
export const fn = (signature: string, returns: string, body: string, { lang = 'sql', kind = 'security definer' } = {}) =>
  `create function ${signature} returns ${returns} language ${lang} ${kind} set search_path = public as $$ ${body} $$;\n`
const f = (signature: string, returns: string, body: string, lang = 'sql') => TABLES + fn(signature, returns, body, { lang })
const pg = (signature: string, returns: string, body: string) => f(signature, returns, `begin ${body} end`, 'plpgsql')

const LEAK = ['reproduced', 'high'] as const
const REVIEW = ['needs_review', 'low'] as const
const PASS = ['passed', undefined] as const
type Expected = readonly [string, string | undefined] | null

/** 함수 f의 모양과 rls/definer의 기대 결과. null이면 알리지 않는다. */
export const routines: Record<string, [string, Expected]> = {
  leak_by_id: [f('f(p_id uuid)', 'setof clients', 'select * from clients where id = p_id'), LEAK],
  leak_list: [f('f()', 'setof clients', 'select * from clients'), LEAK],
  leak_search: [f('f(q text)', 'table(id uuid, tel text)', "select id, phone from clients where name ilike '%' || q || '%'"), LEAK],
  leak_json: [f('f(p_user uuid)', 'jsonb', 'select jsonb_agg(c) from clients c where user_id = p_user'), LEAK],
  leak_default: [f('f(p_user uuid default auth.uid())', 'setof clients', 'select * from clients where user_id = p_user'), LEAK],
  leak_logged_in: [pg('f(p_id uuid)', 'text', "if auth.uid() is null then raise exception 'no'; end if; return (select phone from clients where id = p_id);"), LEAK],
  leak_auth_users: [f('f()', 'setof text', 'select email::text from auth.users'), LEAK],
  delete_by_id: [f('f(p_id uuid)', 'void', 'delete from clients where id = p_id'), LEAK],
  delete_unnamed: [f('f(uuid)', 'void', 'delete from clients where id = $1'), LEAK],
  delete_user: [f('f(p_user uuid)', 'void', 'delete from clients where user_id = p_user'), LEAK],
  update_name: [f('f(p_id uuid, p_name text)', 'void', 'update clients set name = p_name where id = p_id'), LEAK],
  set_role: [f('f(p_user uuid, p_role text)', 'void', 'update members set role = p_role where id = p_user'), LEAK],
  become: [f('f(p_role text)', 'void', 'update members set role = p_role where id = auth.uid()'), LEAK],
  join_by_id: [f('f(p_group uuid)', 'void', 'insert into group_members values (p_group, auth.uid()) on conflict do nothing'), ['needs_review', 'high']],
  leak_nested: [TABLES + fn('private.g()', 'setof clients', 'select * from public.clients') + fn('f()', 'setof clients', 'select * from private.g()'), LEAK],
  /** f는 security definer가 아니지만 안쪽 함수가 샌다. */
  leak_wrapped: [TABLES + fn('private.g()', 'setof clients', 'select * from public.clients') + fn('f()', 'setof clients', 'select * from private.g()', { kind: '' }), LEAK],
  /** 이름이 같은 함수 중 하나만 샌다. */
  leak_overload: [TABLES + fn('f(p uuid)', 'text', "select 'x'::text") + fn('f(p text)', 'setof text', 'select phone from clients'), LEAK],

  find_by_email: [f('f(p_email text)', 'uuid', 'select id from auth.users where email = p_email'), REVIEW],
  name_of: [f('f(p_id uuid)', 'text', 'select name from clients where id = p_id'), REVIEW],
  ask_role: [f('f(p_user uuid)', 'boolean', "select exists(select 1 from members where id = p_user and role = 'user')"), REVIEW],
  total: [f('f()', 'bigint', 'select count(*) from clients'), REVIEW],
  /** 로그인만 보고 모두의 개수를 알려준다. */
  total_logged_in: [f('f()', 'bigint', 'select count(*) from clients where auth.uid() is not null'), REVIEW],
  like: [f('f(p_id uuid)', 'void', 'update clients set likes = likes + 1 where id = p_id'), REVIEW],
  notify: [f('f(p_user uuid, p_body text)', 'void', 'insert into notices(user_id, body) values (p_user, p_body)'), REVIEW],
  insert_as: [f('f(p_user uuid, p_name text)', 'uuid', 'insert into clients(user_id, name) values (p_user, p_name) returning id'), REVIEW],
  /** 정리 작업은 누가 불러도 남의 행을 지운다. */
  purge: [f('f()', 'void', "delete from notices where body <> ''"), REVIEW],
  dynamic: [pg('f(p_sql text)', 'setof text', "if auth.uid() is null then raise exception 'no'; end if; return query execute p_sql;"), REVIEW],
  by_code: [pg('f(p_code text)', 'uuid', "insert into group_members select id, auth.uid() from groups where invite_code = p_code on conflict do nothing; if not found then raise exception 'bad'; end if; return null;"), REVIEW],
  admin_only: [pg('f()', 'setof clients', "if not exists(select 1 from members where id = auth.uid() and role = 'admin') then raise exception 'no'; end if; return query select * from clients;"), REVIEW],
  /** 테스트 회원은 명단에 들어 있다. 명단에서 빼면 막히므로 새는 것이 아니다. */
  roster_only: [pg('f()', 'setof clients', "if not exists(select 1 from admin_users where user_id = auth.uid()) then raise exception 'no'; end if; return query select * from clients;"), REVIEW],
  server_only: [pg('f()', 'setof clients', "if auth.role() <> 'service_role' then raise exception 'no'; end if; return query select * from clients;"), REVIEW],
  metadata: [f('f(p_id uuid)', 'setof clients', "select * from clients where id = p_id and (user_id = auth.uid() or (auth.jwt() -> 'user_metadata' ->> 'role') = 'admin')"), REVIEW],
  /** 끝나지 않을 수 있는 함수는 부르지 않는다. */
  endless: [pg('f()', 'void', 'perform auth.uid(); loop perform 1; end loop;'), REVIEW],
  sleeping: [pg('f()', 'void', 'perform auth.uid(); perform pg_sleep(100);'), REVIEW],

  own_by_id: [f('f(p_id uuid)', 'setof clients', 'select * from clients where id = p_id and user_id = auth.uid()'), PASS],
  own_list: [f('f()', 'setof clients', 'select * from clients where user_id = auth.uid()'), PASS],
  own_total: [f('f()', 'bigint', 'select count(*) from clients where user_id = auth.uid()'), PASS],
  own_delete: [f('f(p_id uuid)', 'void', 'delete from clients where id = p_id and user_id = auth.uid()'), PASS],
  own_checked: [pg('f(p_id uuid)', 'void', "if not exists(select 1 from clients where id = p_id and user_id = auth.uid()) then raise exception 'no'; end if; delete from clients where id = p_id;"), PASS],
  own_rename: [f('f(p_name text)', 'void', 'update clients set name = p_name where user_id = auth.uid()'), PASS],
  own_create: [pg('f(p_name text)', 'uuid', "if auth.uid() is null then raise exception 'no'; end if; insert into clients(user_id, name) values (auth.uid(), p_name); return gen_random_uuid();"), PASS],
  is_member: [f('f(p_group uuid)', 'boolean', 'select exists(select 1 from group_members where group_id = p_group and user_id = auth.uid())'), PASS],
  own_helper: [TABLES + fn('private.mine(p uuid)', 'boolean', 'select exists(select 1 from public.clients where id = p and user_id = auth.uid())')
    + fn('f(p_id uuid)', 'setof clients', "begin if not private.mine(p_id) then raise exception 'no'; end if; return query select * from clients where id = p_id; end", { lang: 'plpgsql' }), PASS],

  revoked: [f('f()', 'setof clients', 'select * from clients') + 'revoke execute on function f() from public, anon, authenticated;', null],
  invoker: [TABLES + fn('f()', 'setof clients', 'select * from clients', { kind: '' }), null],
}
