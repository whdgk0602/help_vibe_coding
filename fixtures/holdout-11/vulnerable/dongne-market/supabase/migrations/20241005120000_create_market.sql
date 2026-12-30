create type listing_status as enum ('selling', 'reserved', 'sold');

create table listings (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text,
  price integer not null check (price >= 0),
  region text not null,
  status listing_status not null default 'selling',
  created_at timestamptz default now()
);

create table messages (
  id bigserial primary key,
  listing_id uuid not null references listings(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  receiver_id uuid not null references auth.users(id) on delete cascade,
  body text not null,
  phone text, -- 직거래할 때 연락처 같이 보내기
  created_at timestamptz default now(),
  check (sender_id <> receiver_id)
);

alter table listings enable row level security;
alter table messages enable row level security;

create policy "매물 전체 공개" on listings for select using (true);
create policy "본인 매물 등록" on listings for insert to authenticated with check (seller_id = auth.uid());
-- 구매자가 '예약하기' 누르면 status 가 바뀌어야 함
create policy "매물 상태 변경" on listings for update using (auth.role() = 'authenticated');
create policy "본인 매물 삭제" on listings for delete to authenticated using (seller_id = auth.uid());

create policy "채팅 조회" on messages for select using (
  exists (select 1 from listings l where l.id = messages.listing_id)
);
create policy "채팅 보내기" on messages for insert to authenticated with check (sender_id = auth.uid());
