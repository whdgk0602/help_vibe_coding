create table public.teams (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  invite_code uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

alter table public.teams enable row level security;
alter table public.team_members enable row level security;

-- security definer so the policies on team_members do not call themselves
create function public.is_team_member(target_team uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.team_members m
    where m.team_id = target_team
      and m.user_id = (select auth.uid())
  );
$$;

create policy teams_select on public.teams for select to authenticated
  using (owner_id = (select auth.uid()) or public.is_team_member(id));
create policy teams_update on public.teams for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy teams_delete on public.teams for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy members_select on public.team_members for select to authenticated
  using (public.is_team_member(team_id));
create policy members_leave on public.team_members for delete to authenticated
  using (user_id = (select auth.uid()));
