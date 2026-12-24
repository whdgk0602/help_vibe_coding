create table public.comments (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id),
  body text not null
);
alter table public.comments enable row level security;
create policy "read" on public.comments for select using (true);
create policy "write own" on public.comments for insert to authenticated with check (auth.uid() = user_id);
create policy "delete" on public.comments for delete to authenticated using (true);
