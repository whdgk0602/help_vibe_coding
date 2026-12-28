create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  repo_token text,
  created_at timestamptz not null default now()
);

alter table public.projects enable row level security;

create policy "Owner full access" on public.projects for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- settings page reads through this view, token itself is never returned
create view public.project_overview with (security_invoker = true) as
  select id, user_id, name, repo_token is not null as connected, created_at
  from public.projects;
