create table public.docs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default 'Untitled',
  content jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index docs_team_idx on public.docs (team_id, updated_at desc);

alter table public.docs enable row level security;

create policy docs_select on public.docs for select to authenticated
  using (public.has_team_role(team_id, '{admin,member}'));
create policy docs_insert on public.docs for insert to authenticated
  with check (author_id = auth.uid() and public.has_team_role(team_id, '{admin,member}'));
create policy docs_update on public.docs for update to authenticated
  using (author_id = auth.uid())
  with check (author_id = auth.uid() and public.has_team_role(team_id, '{admin,member}'));
create policy docs_delete on public.docs for delete to authenticated
  using (author_id = auth.uid());
