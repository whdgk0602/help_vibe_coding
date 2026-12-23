create table public.messages (
  id serial primary key,
  sender_id uuid not null references auth.users(id),
  body text not null
);
alter table public.messages enable row level security;
create policy "own messages" on public.messages for select to authenticated using (auth.uid() = sender_id);
create policy "send" on public.messages for insert to authenticated with check (true);
