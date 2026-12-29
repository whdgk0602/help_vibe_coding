create table favorites (
  user_id uuid not null references profiles (id) on delete cascade,
  item_id bigint not null references items (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

create policy "favorites: 본인 조회" on favorites for select using ((select auth.uid()) = user_id);
create policy "favorites: 본인 추가" on favorites for insert with check ((select auth.uid()) = user_id);
create policy "favorites: 본인 삭제" on favorites for delete using ((select auth.uid()) = user_id);

create table chat_messages (
  id bigserial primary key,
  item_id bigint not null references items (id) on delete cascade,
  sender_id uuid not null references profiles (id) on delete cascade,
  receiver_id uuid not null references profiles (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  check (sender_id <> receiver_id)
);
alter table chat_messages enable row level security;

create policy "chat: 대화 당사자 조회" on chat_messages for select
  using ((select auth.uid()) in (sender_id, receiver_id));
create policy "chat: 보내기" on chat_messages for insert
  with check ((select auth.uid()) = sender_id);
