create table public.chat_rooms (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references auth.users (id) on delete cascade,
  seller_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (buyer_id <> seller_id)
);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.chat_rooms (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

alter table public.chat_rooms enable row level security;
alter table public.chat_messages enable row level security;

create policy "read own rooms" on public.chat_rooms
  for select to authenticated using ((select auth.uid()) in (buyer_id, seller_id));
create policy "buyer opens room" on public.chat_rooms
  for insert to authenticated with check (buyer_id = (select auth.uid()));

create policy "read room messages" on public.chat_messages
  for select to authenticated using (exists (
    select 1 from public.chat_rooms r
    where r.id = chat_messages.room_id and (select auth.uid()) in (r.buyer_id, r.seller_id)
  ));
create policy "send message" on public.chat_messages
  for insert to authenticated with check (sender_id = (select auth.uid()) and exists (
    select 1 from public.chat_rooms r
    where r.id = chat_messages.room_id and (select auth.uid()) in (r.buyer_id, r.seller_id)
  ));
