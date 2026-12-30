/** 회원 두 명이 나오는 테이블의 모양. v는 구멍, s는 안전한 것 */
const U = 'uuid not null references auth.users'
/** 보낸 사람과 받는 사람이 있는 메시지 */
const chat = (extra: string, before = '') => `create table messages(id uuid primary key default gen_random_uuid(), sender_id ${U}, receiver_id ${U}, body text not null, phone text ${extra}); ${before} alter table messages enable row level security;`
const NE = ', check (sender_id <> receiver_id)'
const BOTH = `create policy r on messages for select using (auth.uid() in (sender_id, receiver_id)); create policy i on messages for insert with check (auth.uid() = sender_id);`
const OPEN = `create policy r on messages for select using (true);`
const LOGIN = `create policy r on messages for select to authenticated using (true); create policy i on messages for insert to authenticated with check (true);`
const ALL = `create policy r on messages for select using (auth.uid() in (sender_id, receiver_id)); create policy u on messages for all to authenticated using (true) with check (true);`
const PROFILES = `create table profiles(id uuid primary key references auth.users, nickname text unique, phone text); alter table profiles enable row level security; create policy p on profiles for select using (auth.uid() = id);`
const viaProfiles = chat(NE).replaceAll('references auth.users', 'references profiles')
const friendships = (policy: string) => `create table friendships(user_a ${U}, user_b ${U}, memo text, email text, primary key(user_a, user_b), check (user_a < user_b)); alter table friendships enable row level security; create policy r on friendships for select using (${policy});`
const requests = (rest: string) => `create table friend_requests(id bigint generated always as identity primary key, requester_id ${U}, addressee_id ${U}, status text not null default 'pending' check (status in ('pending','accepted')), email text, unique(requester_id, addressee_id), check (requester_id <> addressee_id)); alter table friend_requests enable row level security;
  create policy r on friend_requests for select using (auth.uid() in (requester_id, addressee_id)); ${rest}`
const rooms = (policy: string) => `create table rooms(id uuid primary key default gen_random_uuid(), buyer_id ${U}, seller_id ${U}, check (buyer_id <> seller_id)); alter table rooms enable row level security; create policy r on rooms for select using (auth.uid() in (buyer_id, seller_id));
  create table texts(id uuid primary key default gen_random_uuid(), room_id uuid not null references rooms, sender_id ${U}, body text, phone text); alter table texts enable row level security; create policy t on texts for select ${policy};`

export const pairs = {
  v1_ne_open: chat(NE) + OPEN,
  v2_ne_login: chat(NE) + LOGIN,
  v3_ne_all: chat(NE) + ALL,
  v4_ne_norls: chat(NE).replace('alter table messages enable row level security;', ''),
  v5_bang: chat(', constraint no_self check (sender_id != receiver_id)') + OPEN,
  v6_distinct: chat(', check (sender_id is distinct from receiver_id)') + OPEN,
  v7_not_eq: chat(', check (not (sender_id = receiver_id))') + OPEN,
  v8_profiles: PROFILES + viaProfiles + OPEN,
  v9_trigger: chat('', `create function ns() returns trigger language plpgsql as $$ begin if new.sender_id = new.receiver_id then raise exception 'self'; end if; return new; end $$; create trigger t before insert on messages for each row execute function ns();`) + OPEN,
  v10_ordered: friendships('true'),
  v11_friend_req: requests(`create policy u on friend_requests for update to authenticated using (true); create policy r2 on friend_requests for select to authenticated using (status = 'pending');`),
  v12_follow_insert: `create table follows(follower_id ${U}, following_id ${U}, primary key(follower_id, following_id), check (follower_id <> following_id)); alter table follows enable row level security; create policy i on follows for insert to authenticated with check (true); create policy r on follows for select using (true);`,
  v13_block_delete: `create table blocks(blocker_id ${U}, blocked_id ${U}, reason text, primary key(blocker_id, blocked_id), check (blocker_id <> blocked_id)); alter table blocks enable row level security; create policy r on blocks for select using (blocker_id = auth.uid()); create policy d on blocks for all to authenticated using (true);`,
  v14_couple: `create table couples(id uuid primary key default gen_random_uuid(), user_id ${U} unique, partner_id ${U} unique, phone text, check (user_id <> partner_id)); alter table couples enable row level security; create policy r on couples for select to authenticated using (true);`,
  v15_transfer: `create table accounts(id uuid primary key default gen_random_uuid(), user_id ${U}, name text); alter table accounts enable row level security; create policy a on accounts for select using (user_id = auth.uid());
    create table transfers(id uuid primary key default gen_random_uuid(), user_id ${U}, from_account uuid not null references accounts, to_account uuid not null references accounts, memo text, phone text, check (from_account <> to_account)); alter table transfers enable row level security; create policy r on transfers for select using (true);`,
  v16_child: rooms('to authenticated using (true)'),
  v17_nullable: chat(NE).replace(`receiver_id ${U}`, 'receiver_id uuid references auth.users') + OPEN,
  v18_nofk: chat(NE).replace(`receiver_id ${U}`, 'receiver_id uuid not null') + OPEN,
  v19_three: `create table reviews(id uuid primary key default gen_random_uuid(), order_id uuid, reviewer_id ${U}, reviewee_id ${U}, mediator_id ${U}, phone text, check (reviewer_id <> reviewee_id), check (mediator_id <> reviewer_id and mediator_id <> reviewee_id)); alter table reviews enable row level security; create policy r on reviews for select using (true);`,
  /** 받는 사람이 보낸 사람의 메시지를 고친다. 정상인 수락, 읽음 표시와 구별할 수 없어 알리지 않는다. */
  v20_receiver_edit: `${chat(NE)}create policy r on messages for select using (auth.uid() in (sender_id, receiver_id)); create policy u on messages for update using (auth.uid() = receiver_id) with check (true);`,
  s1_both: chat(NE) + BOTH,
  s2_profiles: PROFILES + viaProfiles + BOTH,
  s3_ordered: friendships('auth.uid() = user_a or auth.uid() = user_b'),
  s4_request: requests(`create policy i on friend_requests for insert with check (requester_id = auth.uid()); create policy u on friend_requests for update using (addressee_id = auth.uid()); create policy d on friend_requests for delete using (requester_id = auth.uid() or addressee_id = auth.uid());`),
  s5_room: rooms('using (exists (select 1 from rooms r where r.id = room_id and auth.uid() in (r.buyer_id, r.seller_id)))'),
  s6_nocheck: chat('') + BOTH,
}

const IN_ROOM = `exists (select 1 from rooms r where r.id = room_id and auth.uid() in (r.buyer_id, r.seller_id))`
const room = (check: string, extra = '', author = 'sender_id') => `create table rooms(id bigint generated always as identity primary key, buyer_id ${U}, seller_id ${U}${check}); alter table rooms enable row level security; create policy r on rooms for select using (auth.uid() in (buyer_id, seller_id));
  create table texts(id bigint generated always as identity primary key, room_id bigint not null references rooms, ${author} ${U}, body text); alter table texts enable row level security; create policy s on texts for select using (${IN_ROOM}); create policy i on texts for insert with check (${extra}${IN_ROOM});`
const direct = (insert: string, a = 'sender_id', b = 'receiver_id') => `create table texts(id bigint generated always as identity primary key, ${a} ${U}, ${b} ${U}, body text, is_read boolean default false, check (${a} <> ${b})); alter table texts enable row level security;
  create policy s on texts for select using (auth.uid() in (${a}, ${b})); create policy i on texts for insert with check (${insert});`
const members = (extra: string, before = '') => `create table rooms(id bigint generated always as identity primary key, name text); create table room_members(room_id bigint references rooms, user_id ${U}, primary key(room_id, user_id)); create table texts(id bigint generated always as identity primary key, room_id bigint not null references rooms, sender_id ${U}, body text);
  alter table rooms enable row level security; alter table room_members enable row level security; alter table texts enable row level security; create policy m on room_members for select using (user_id = auth.uid()); ${before}
  create policy s on texts for select using (exists (select 1 from room_members m where m.room_id = texts.room_id and m.user_id = auth.uid()));
  create policy i on texts for insert with check (${extra}exists (select 1 from room_members m where m.room_id = texts.room_id and m.user_id = auth.uid()));`
const ME = 'sender_id = auth.uid() and '
const DIFFERENT = ', check (buyer_id <> seller_id)'

/** 같은 방에 있는 상대가 내 이름으로 글을 넣는 모양. f는 구멍, g는 막혔거나 정상인 것 */
export const forgeries = {
  f1_room: room(DIFFERENT),
  f2_room_nocheck: room(''),
  f3_members: members(''),
  f4_direct: direct('auth.uid() in (sender_id, receiver_id)'),
  f5_function: members('').replace(/create policy i .*$/s, () => `create function in_room(r bigint) returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from room_members where room_id = r and user_id = auth.uid()) $$; create policy i on texts for insert with check (in_room(room_id));`),
  f6_for_all: room(DIFFERENT).replace(/create policy i .*$/s, `create policy a on texts for all using (${IN_ROOM}) with check (${IN_ROOM});`),
  g1_room: room(DIFFERENT, ME),
  g2_members: members(ME),
  g3_direct: direct('auth.uid() = sender_id'),
  /** 선생님이 학생을 넣어 예약을 만드는 것은 정상이다. */
  g4_booking: direct('auth.uid() = tutor_id', 'student_id', 'tutor_id'),
  /** 같은 팀 회원에게 일을 맡기는 것은 정상이다. */
  g5_assign: members('').replaceAll('sender_id', 'assignee_id'),
  /** 트리거가 보낸 사람을 본인으로 바꾼다. */
  g6_trigger: members('', `create function mine() returns trigger language plpgsql as $$ begin new.sender_id := auth.uid(); return new; end $$; create trigger t before insert on texts for each row when (auth.uid() is not null) execute function mine();`),
}

/** 주문에 후기를 남기는 테이블. write는 후기 추가 정책 */
const reviews = (write: string, extra = '', author = 'author_id') => `create table orders(id bigint generated always as identity primary key, buyer_id ${U}, status text not null default 'pending' check (status in ('pending','completed')));
  create table reviews(id bigint generated always as identity primary key, order_id bigint not null references orders, ${author} ${U}, content text${extra});
  alter table orders enable row level security; alter table reviews enable row level security;
  create policy o on orders for select using (buyer_id = auth.uid()); create policy r on reviews for select using (true); create policy i on reviews for insert with check (${write});`
const ORDER = (and = '') => `exists (select 1 from orders o where o.id = order_id${and})`

/** 자기 주문을 가리키며 남의 이름으로 후기를 쓰는 모양. h는 구멍, k는 막혔거나 정상인 것 */
export const ownParents = {
  h1_any: reviews(ORDER()),
  h2_completed: reviews(ORDER(" and o.status = 'completed'")),
  h3_buyer: reviews(ORDER(' and o.buyer_id = auth.uid()')),
  h4_buyer_completed: reviews(ORDER(" and o.buyer_id = auth.uid() and o.status = 'completed'")),
  h5_one_each: reviews(ORDER(), ', unique (order_id)'),
  k1_author: reviews(`author_id = auth.uid() and ${ORDER()}`),
  k2_completed: reviews(`author_id = auth.uid() and ${ORDER(" and o.status = 'completed'")}`),
  /** 담당자를 적는 컬럼이면 남을 적는 것이 정상이다. */
  k3_assignee: reviews(ORDER(), '', 'assignee_id'),
}
