create table listings (
  id bigserial primary key,
  seller_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 80),
  description text not null default '',
  price integer not null check (price >= 0),
  region_name text not null,
  status text not null default 'selling' check (status in ('selling','reserved','sold')),
  view_count integer not null default 0,
  created_at timestamptz not null default now()
);

create table favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  listing_id bigint not null references listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

alter table listings enable row level security;
alter table favorites enable row level security;

create policy "매물은 전체 공개" on listings for select using (true);
create policy "본인 매물 등록" on listings for insert to authenticated with check (seller_id = auth.uid());
create policy "본인 매물 수정" on listings for update to authenticated using (seller_id = auth.uid());
create policy "본인 매물 삭제" on listings for delete to authenticated using (seller_id = auth.uid());

create policy "찜 조회" on favorites for select to authenticated using (user_id = auth.uid());
create policy "로그인하면 찜 가능" on favorites for insert with check (auth.uid() is not null);
create policy "찜 해제" on favorites for delete to authenticated using (user_id = auth.uid());
