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

/** 남의 행의 상태를 바꾸는 함수를 시험하는 테이블 */
export const STATES = `create table bookings(id uuid primary key default gen_random_uuid(), user_id ${U}, phone text, status text not null default 'booked' check (status in ('booked','cancelled','done')), note text, pin text); alter table bookings enable row level security; create policy o on bookings for select using (user_id = auth.uid());
create table posts(id uuid primary key default gen_random_uuid(), user_id ${U}, title text not null, likes int not null default 0, views bigint not null default 0, rating numeric, hidden boolean not null default false, reported boolean not null default false, report_count int not null default 0, last_viewed_at timestamptz, tags text[] not null default '{}'); alter table posts enable row level security; create policy r on posts for select using (true);
create table likes(post_id uuid references posts, user_id uuid references auth.users, primary key(post_id, user_id)); alter table likes enable row level security;
create table reports(id serial primary key, post_id uuid references posts, reporter_id uuid references auth.users); alter table reports enable row level security;
create table products(id uuid primary key default gen_random_uuid(), seller_id ${U}, title text not null, price int not null default 100, stock int not null default 5, status text not null default 'on_sale' check (status in ('on_sale','reserved','sold')), buyer_id uuid references auth.users); alter table products enable row level security; create policy r on products for select using (true);
create table offers(id uuid primary key default gen_random_uuid(), product_id uuid not null references products, buyer_id ${U}, state text not null default 'open' check (state in ('open','accepted'))); alter table offers enable row level security; create policy o on offers for select using (buyer_id = auth.uid());
create table orders(id uuid primary key default gen_random_uuid(), user_id ${U}, amount int not null default 100, paid boolean not null default false, address text, paid_at timestamptz); alter table orders enable row level security; create policy o on orders for select using (user_id = auth.uid());
create table wallets(user_id uuid primary key references auth.users, balance int not null default 0); alter table wallets enable row level security; create policy o on wallets for select using (user_id = auth.uid());
create table rides(id uuid primary key default gen_random_uuid(), driver_id ${U}, closed boolean not null default false, departs_at timestamptz not null default now()); alter table rides enable row level security; create policy r on rides for select using (true);
create table friend_requests(id uuid primary key default gen_random_uuid(), sender_id ${U}, receiver_id ${U}, status text not null default 'pending' check (status in ('pending','accepted')), check (sender_id <> receiver_id)); alter table friend_requests enable row level security; create policy p on friend_requests for select using (auth.uid() in (sender_id, receiver_id));
create table tickets(id uuid primary key default gen_random_uuid(), assignee_id uuid references auth.users, title text not null); alter table tickets enable row level security; create policy r on tickets for select using (assignee_id = auth.uid());
create table staff(user_id uuid primary key references auth.users); alter table staff enable row level security;
`
const LOGIN = "if auth.uid() is null then raise exception 'no'; end if;"
const s = (signature: string, body: string, check = LOGIN) => STATES + fn(signature, 'void', `begin ${check} ${body} end`, { lang: 'plpgsql' })

/** 남의 행을 바꾸는 함수. 고쳐야 하는 것과 누구나 해도 되는 것을 나눈다. */
export const states: Record<string, [string, Expected]> = {
  cancel_anyone: [s('f(p_id uuid)', "update bookings set status = 'cancelled' where id = p_id;", ''), LEAK],
  cancel_logged_in: [s('f(p_id uuid)', "update bookings set status = 'cancelled' where id = p_id;"), LEAK],
  /** 비고란에 글자로 적은 id는 당사자가 되었다는 뜻이 아니다. */
  cancel_noted: [s('f(p_id uuid)', "update bookings set status = 'cancelled', note = 'by ' || auth.uid() where id = p_id;"), LEAK],
  set_status: [s('f(p_id uuid, p_status text)', 'update bookings set status = p_status where id = p_id;'), LEAK],
  mark_paid: [s('f(p_id uuid)', 'update orders set paid = true, paid_at = now() where id = p_id;'), LEAK],
  set_amount: [s('f(p_id uuid, p_amount int)', 'update orders set amount = p_amount where id = p_id;'), LEAK],
  clear_address: [s('f(p_id uuid)', 'update orders set address = null where id = p_id;'), LEAK],
  hide_post: [s('f(p_id uuid)', 'update posts set hidden = true where id = p_id;'), LEAK],
  close_ride: [s('f(p_id uuid)', 'update rides set closed = true where id = p_id;', ''), LEAK],
  take_over: [s('f(p_id uuid)', 'update posts set user_id = auth.uid() where id = p_id;'), LEAK],
  /** 받는 사람인지 확인하지 않는다. */
  accept_any: [s('f(p_id uuid)', "update friend_requests set status = 'accepted' where id = p_id;"), LEAK],

  /** 재고 줄이기와 바뀐 모양이 같아 나누지 못한다. */
  move_balance: [s('f(p_from uuid, p_amount int)', 'update wallets set balance = balance - p_amount where user_id = p_from; update wallets set balance = balance + p_amount where user_id = auth.uid();'), REVIEW],
  like_post: [s('f(p_id uuid)', 'update posts set likes = likes + 1 where id = p_id;', ''), REVIEW],
  like_once: [s('f(p_id uuid)', 'insert into likes values (p_id, auth.uid()) on conflict do nothing; update posts set likes = likes + 1 where id = p_id;'), REVIEW],
  view_post: [s('f(p_id uuid)', 'update posts set views = views + 1, last_viewed_at = now() where id = p_id;', ''), REVIEW],
  rate_post: [s('f(p_id uuid, p_rating int)', 'update posts set rating = (coalesce(rating, 0) + p_rating) / 2 where id = p_id;'), REVIEW],
  report_post: [s('f(p_id uuid)', 'insert into reports(post_id, reporter_id) values (p_id, auth.uid()); update posts set reported = true, report_count = report_count + 1 where id = p_id;'), REVIEW],
  report_unsigned: [s('f(p_id uuid)', 'update posts set reported = true where id = p_id;'), REVIEW],
  buy: [s('f(p_id uuid)', "update products set status = 'sold', buyer_id = auth.uid() where id = p_id and status = 'on_sale';"), REVIEW],
  /** 비회원이 부르면 산 사람이 비지만, 회원이 부르면 남는다. */
  buy_unchecked: [s('f(p_id uuid)', "update products set status = 'sold', buyer_id = auth.uid() where id = p_id;", ''), REVIEW],
  bid: [s('f(p_id uuid, p_price int)', 'update products set price = p_price, buyer_id = auth.uid() where id = p_id;'), REVIEW],
  less_stock: [s('f(p_id uuid)', 'update products set stock = stock - 1 where id = p_id;'), REVIEW],
  less_stock_by: [s('f(p_id uuid, p_count int)', 'update products set stock = stock - p_count where id = p_id;'), REVIEW],
  /** 개수가 바뀌면서 상태도 바뀌는 구매나 참여는 좋아요와 같은 종류다. */
  sell_out: [s('f(p_id uuid)', "update products set stock = stock - 1, status = 'sold' where id = p_id;"), REVIEW],
  join_buy: [s('f(p_id uuid)', 'update posts set likes = likes + 1, hidden = true where id = p_id;'), REVIEW],
  /** 다른 테이블에만 남겨도 누가 했는지 남은 것이다. */
  logged_elsewhere: [s('f(p_id uuid)', 'update posts set hidden = true where id = p_id; insert into reports(post_id, reporter_id) values (p_id, auth.uid());'), REVIEW],
  add_tag: [s('f(p_id uuid)', "update posts set tags = array_append(tags, 'x') where id = p_id;"), REVIEW],
  claim_ticket: [s('f(p_id uuid)', 'update tickets set assignee_id = auth.uid() where id = p_id;'), REVIEW],
  expire_all: [s('f()', 'update rides set closed = true where departs_at < now();', ''), REVIEW],
  staff_only: [s('f(p_id uuid)', "if not exists(select 1 from staff where user_id = auth.uid()) then raise exception 'no'; end if; update bookings set status = 'done' where id = p_id;"), REVIEW],
  /** 받은 사람이 상대가 보낸 요청의 상태를 바꾸는 것은 정상이다. */
  accept_received: [s('f(p_id uuid)', "update friend_requests set status = 'accepted' where id = p_id and receiver_id = auth.uid();"), REVIEW],
  cancel_with_pin: [s('f(p_id uuid, p_pin text)', "update bookings set status = 'cancelled' where id = p_id and pin = p_pin;", ''), REVIEW],

  cancel_own: [s('f(p_id uuid)', "update bookings set status = 'cancelled' where id = p_id and user_id = auth.uid();"), PASS],
  sell_own: [s('f(p_id uuid)', "update products set status = 'sold' where id = p_id and seller_id = auth.uid();"), PASS],
  accept_offer: [s('f(p_id uuid)', "update offers o set state = 'accepted' from products p where o.id = p_id and p.id = o.product_id and p.seller_id = auth.uid();"), PASS],
}
