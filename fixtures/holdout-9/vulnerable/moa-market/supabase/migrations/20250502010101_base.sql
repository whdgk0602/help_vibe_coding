create table profiles (
  id uuid primary key references auth.users on delete cascade,
  nickname text not null check (char_length(nickname) between 2 and 12),
  avatar_url text,
  phone text,
  manner_score numeric(3,1) not null default 36.5,
  created_at timestamptz not null default now()
);
alter table profiles enable row level security;

create policy "profiles: 전체 조회" on profiles for select using (true);
create policy "profiles: 본인 등록" on profiles for insert with check ((select auth.uid()) = id);
create policy "profiles: 본인 수정" on profiles for update using ((select auth.uid()) = id);

create table items (
  id bigserial primary key,
  seller_id uuid not null references profiles (id) on delete cascade,
  title text not null,
  description text not null default '',
  price integer not null check (price >= 0),
  region text not null,
  status text not null default 'on_sale' check (status in ('on_sale', 'reserved', 'sold')),
  reserved_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table items enable row level security;

create policy "items: 전체 조회" on items for select using (true);
create policy "items: 판매자 등록" on items for insert with check ((select auth.uid()) = seller_id);
create policy "items: 판매자 삭제" on items for delete using ((select auth.uid()) = seller_id);
-- 판매자는 언제나, 구매자는 판매중일 때만 예약 걸 수 있게
create policy "items: 수정" on items for update to authenticated
  using ((select auth.uid()) = seller_id or status = 'on_sale')
  with check (true);
