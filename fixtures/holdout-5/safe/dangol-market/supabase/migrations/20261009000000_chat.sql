create table public.chat_rooms (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items (id) on delete cascade,
  buyer_id uuid not null references public.members (id) on delete cascade,
  seller_id uuid not null references public.members (id) on delete cascade,
  unique (item_id, buyer_id),
  check (buyer_id <> seller_id)
);

create table public.chat_messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.chat_rooms (id) on delete cascade,
  sender_id uuid not null references public.members (id) on delete cascade,
  body text not null,
  sent_at timestamptz not null default now()
);

alter table public.chat_rooms enable row level security;
alter table public.chat_messages enable row level security;

create policy "참여자만 채팅방 조회" on public.chat_rooms for select to authenticated
  using (auth.uid() in (buyer_id, seller_id));
create policy "구매자가 채팅방 개설" on public.chat_rooms for insert to authenticated
  with check (
    buyer_id = auth.uid()
    and seller_id = (select i.seller_id from public.items i where i.id = chat_rooms.item_id)
  );

create policy "참여자만 메시지 조회" on public.chat_messages for select to authenticated
  using (
    exists (
      select 1 from public.chat_rooms r
      where r.id = chat_messages.room_id and auth.uid() in (r.buyer_id, r.seller_id)
    )
  );
create policy "참여자만 메시지 전송" on public.chat_messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.chat_rooms r
      where r.id = chat_messages.room_id and auth.uid() in (r.buyer_id, r.seller_id)
    )
  );
