create table if not exists public.cover_letters (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users on delete cascade not null,
  title text not null,
  body text not null default '',
  is_public boolean not null default false,
  created_at timestamptz default now()
);

alter table public.cover_letters enable row level security;

create policy "Owners manage cover letters" on public.cover_letters
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Published cover letters are viewable" on public.cover_letters
  for select using (is_public);
