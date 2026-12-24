create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null
);
create table public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (team_id, user_id)
);
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  author_id uuid not null references auth.users(id),
  body text not null
);
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.documents enable row level security;
create policy "see own membership" on public.team_members for select to authenticated using (user_id = auth.uid());
create policy "see own teams" on public.teams for select to authenticated
  using (exists (select 1 from public.team_members m where m.team_id = teams.id and m.user_id = auth.uid()));
create policy "team documents" on public.documents for select to authenticated
  using (exists (select 1 from public.team_members m where m.team_id = documents.team_id and m.user_id = auth.uid()));
create policy "write own documents" on public.documents for insert to authenticated
  with check (author_id = auth.uid() and exists (select 1 from public.team_members m where m.team_id = documents.team_id and m.user_id = auth.uid()));
