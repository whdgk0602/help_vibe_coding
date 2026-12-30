/** 테스트 데이터를 만들기 까다로운 조건. 모두 누구나 읽을 수 있어, 데이터만 만들면 읽기가 재현된다. */
const U = 'uuid not null references auth.users'
const one = (columns: string) => `create table t(id bigint generated always as identity primary key, user_id ${U}, phone text, ${columns}); alter table t enable row level security; create policy r on t for select using (true);`
const org = (body: string) => `create table orgs(id uuid primary key default gen_random_uuid(), name text); create table members(org_id uuid not null references orgs, user_id ${U}, role text not null default 'member', primary key(org_id, user_id));
  alter table orgs enable row level security; alter table members enable row level security; ${body} alter table t enable row level security; create policy r on t for select using (true);`

export const constraints = {
  n1_between: one('price int not null check (price between 10000 and 500000)'),
  n2_gte: one('price int not null check (price >= 5000)'),
  n3_gt_numeric: one('amount numeric(10,2) not null check (amount > 1000)'),
  n4_year: one('birth_year int not null check (birth_year >= 1900 and birth_year <= 2100)'),
  n5_multiple: one('price int not null check (price % 100 = 0 and price > 0)'),
  n6_negative: one('delta int not null check (delta < 0)'),
  n7_latitude: one('lat double precision not null check (lat between 33 and 39)'),
  n8_two: one('min_age int not null, max_age int not null, check (min_age >= 14 and max_age > min_age)'),
  n9_rating: one('rating smallint not null check (rating between 1 and 5)'),
  l1_min: one('body text not null check (char_length(body) >= 50)'),
  l2_exact: one('code text not null check (length(code) = 6)'),
  l3_range: one('nick text not null check (char_length(nick) between 2 and 4)'),
  l4_char: one(`code char(3) not null check (code = upper(code) and code ~ '^[A-Z]+$')`),
  l5_long: one('body text not null check (char_length(body) between 1 and 5000), title text not null check (char_length(title) between 1 and 2000), check (title <> body)'),
  r1_month: one(`month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')`),
  r2_slug: one(`slug text not null check (slug ~ '^[a-z0-9-]{3,40}$')`),
  r3_phone: one(`tel text not null check (tel ~ '^010-[0-9]{4}-[0-9]{4}$')`),
  r4_digits: one(`biz_no text not null check (biz_no ~ '^\\d{10}$')`),
  r5_hex: one(`color text not null check (color ~* '^#[0-9a-f]{6}$')`),
  r6_code: one(`invite text not null check (invite ~ '^[A-Z0-9]{8}$')`),
  r7_url: one(`site text not null check (site like 'https://%')`),
  r8_prefix: one(`path text not null check (path like '/uploads/%')`),
  r9_time: one(`open_at text not null check (open_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')`),
  r10_unique: one(`invite text not null unique check (invite ~ '^[A-Z0-9]{8}$')`),
  d1_first_day: one('month date not null check (extract(day from month) = 1)'),
  d2_trunc: one(`month date not null check (month = date_trunc('month', month)::date)`),
  d3_order: one('start_date date not null, end_date date not null, check (end_date > start_date)'),
  d4_order_ts: one('starts_at timestamptz not null, ends_at timestamptz not null, check (ends_at > starts_at)'),
  d5_after: one(`due date not null check (due > '2024-01-01')`),
  d6_birth: one(`birth date not null check (birth >= '1900-01-01' and birth <= '2020-12-31')`),
  d7_times: one('open_time time not null, close_time time not null, check (close_time > open_time)'),
  x1_either: one('email text, tel text, check (email is not null or tel is not null)'),
  x2_only_one: one('post_id int, comment_id int, check (num_nonnulls(post_id, comment_id) = 1)'),
  x3_xor: one('post_id int, comment_id int, check ((post_id is null) <> (comment_id is null))'),
  x4_status_date: one(`status text not null default 'draft' check (status in ('draft','done')), done_at timestamptz, check ((status = 'done') = (done_at is not null))`),
  a1_array: one('tags text[] not null check (array_length(tags, 1) between 1 and 5)'),
  a2_cardinality: one('tags text[] not null check (cardinality(tags) > 0)'),
  j1_key: one(`opts jsonb not null check (opts ? 'theme')`),
  e1_domain: `create domain krw as int check (value >= 1000); ${one('price krw not null')}`,
  e2_range: one('during tstzrange not null'),
  e3_point: one('pos point not null'),
  f1_composite: org(`create table t(id bigint generated always as identity primary key, org_id uuid not null references orgs, assignee_id ${U}, phone text, foreign key(org_id, assignee_id) references members(org_id, user_id));`),
  f2_composite_only: org('create table t(id bigint generated always as identity primary key, org_id uuid not null, user_id uuid not null, phone text, foreign key(org_id, user_id) references members(org_id, user_id));'),
  /** 주인을 알 수 없어 확인 필요가 맞다. */
  f3_no_owner: org(`create table s(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs, user_id ${U}, unique(id, org_id), foreign key(org_id, user_id) references members); alter table s enable row level security;
    create table t(id bigint generated always as identity primary key, shift_id uuid not null, org_id uuid not null, phone text, foreign key(shift_id, org_id) references s(id, org_id));`),
  f4_nullable: org(`create table t(id bigint generated always as identity primary key, org_id uuid not null references orgs, created_by ${U}, assignee_id uuid, phone text, foreign key(org_id, assignee_id) references members(org_id, user_id));`),
  f5_same_org: org(`create table p(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs, name text, unique(org_id, id)); alter table p enable row level security;
    create table t(id bigint generated always as identity primary key, org_id uuid not null references orgs, project_id uuid not null, author_id ${U}, phone text, foreign key(org_id, project_id) references p(org_id, id));`),
  /** 상품과 판매자를 함께 가리키고, 구매자는 판매자와 달라야 한다. */
  f6_other_seller: `create table items(id uuid primary key default gen_random_uuid(), seller_id ${U}, title text, unique(id, seller_id)); alter table items enable row level security;
    create table t(id bigint generated always as identity primary key, item_id uuid not null, seller_id ${U}, buyer_id ${U}, phone text, foreign key(item_id, seller_id) references items(id, seller_id), check (seller_id <> buyer_id)); alter table t enable row level security; create policy r on t for select using (true);`,
  /** 판매자는 상품을 통해서만 회원을 가리킨다. */
  f7_seller_by_item: `create table items(id uuid primary key default gen_random_uuid(), seller_id ${U}, title text, unique(id, seller_id)); alter table items enable row level security;
    create table t(id bigint generated always as identity primary key, item_id uuid not null, seller_id uuid not null, buyer_id ${U}, phone text, foreign key(item_id, seller_id) references items(id, seller_id), unique (item_id, buyer_id), check (seller_id <> buyer_id)); alter table t enable row level security; create policy r on t for select using (true);`,
  /** 습관마다 하루에 한 번 */
  k1_daily: `create table habits(id uuid primary key default gen_random_uuid(), user_id ${U}, unique(id, user_id)); alter table habits enable row level security;
    create table t(habit_id uuid not null, user_id uuid not null, day date not null default current_date, phone text, primary key(habit_id, day), foreign key(habit_id, user_id) references habits(id, user_id)); alter table t enable row level security; create policy r on t for select using (true);`,
  /** 주문마다 결제가 하나 */
  k2_one_each: `create table orders(id uuid primary key default gen_random_uuid(), user_id ${U}); alter table orders enable row level security;
    create table t(id bigint generated always as identity primary key, order_id uuid not null unique references orders, buyer_id ${U}, phone text); alter table t enable row level security; create policy r on t for select using (true);`,
}
