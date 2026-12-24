create table public.chat_rooms (
  id uuid primary key default gen_random_uuid(),
  listing_id bigint not null,
  seller_id uuid not null,
  buyer_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- 방의 판매자는 반드시 그 매물의 판매자
  foreign key (listing_id, seller_id) references public.listings (id, seller_id) on delete cascade,
  unique (listing_id, buyer_id),
  check (seller_id <> buyer_id)
);

create table public.chat_messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.chat_rooms (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  sent_at timestamptz not null default now()
);

alter table public.chat_rooms enable row level security;
alter table public.chat_messages enable row level security;

create policy "참여 중인 방" on public.chat_rooms for select to authenticated
  using (auth.uid() in (seller_id, buyer_id));
-- 대화는 구매자가 시작한다
create policy "구매자가 방 개설" on public.chat_rooms for insert to authenticated
  with check (buyer_id = auth.uid());

create policy "방 참여자만 읽기" on public.chat_messages for select to authenticated
  using (
    exists (
      select 1 from public.chat_rooms r
      where r.id = chat_messages.room_id
        and auth.uid() in (r.seller_id, r.buyer_id)
    )
  );
create policy "본인 이름으로 보내기" on public.chat_messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.chat_rooms r
      where r.id = chat_messages.room_id
        and auth.uid() in (r.seller_id, r.buyer_id)
    )
  );
