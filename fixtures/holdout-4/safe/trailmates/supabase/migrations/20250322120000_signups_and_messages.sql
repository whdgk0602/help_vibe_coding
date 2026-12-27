create table public.hike_signups (
  hike_id uuid not null references public.hikes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  note text,
  created_at timestamptz not null default now(),
  primary key (hike_id, user_id)
);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  started_by uuid not null references auth.users (id) on delete cascade,
  participant_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (started_by <> participant_id)
);

create table public.messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  sent_at timestamptz not null default now()
);

alter table public.hike_signups enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

-- The hiker and the host of that hike can see a signup
create policy "signup visible to hiker and host" on public.hike_signups
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.hikes h
      where h.id = hike_signups.hike_id and h.host_id = auth.uid()
    )
  );
create policy "sign yourself up" on public.hike_signups
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.hikes h
      where h.id = hike_signups.hike_id and h.visibility = 'public'
    )
  );
create policy "cancel your signup" on public.hike_signups
  for delete to authenticated using (user_id = auth.uid());

create policy "participants see conversation" on public.conversations
  for select to authenticated
  using (auth.uid() in (started_by, participant_id));
create policy "start a conversation" on public.conversations
  for insert to authenticated
  with check (started_by = auth.uid());

create policy "participants read messages" on public.messages
  for select to authenticated
  using (
    exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and auth.uid() in (c.started_by, c.participant_id)
    )
  );
create policy "participants send as themselves" on public.messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and auth.uid() in (c.started_by, c.participant_id)
    )
  );
