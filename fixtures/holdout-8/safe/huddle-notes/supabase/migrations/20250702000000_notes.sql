create table public.notes (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users (id),
  title text not null,
  body text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.notes enable row level security;

create policy notes_read on public.notes for select to authenticated
  using (private.is_team_member(team_id));
create policy notes_create on public.notes for insert to authenticated
  with check (author_id = (select auth.uid()) and private.is_team_member(team_id));
create policy notes_edit on public.notes for update to authenticated
  using (author_id = (select auth.uid()) and private.is_team_member(team_id))
  with check (author_id = (select auth.uid()) and private.is_team_member(team_id));
create policy notes_remove on public.notes for delete to authenticated
  using (author_id = (select auth.uid()));
