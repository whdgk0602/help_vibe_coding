create schema if not exists private;
grant usage on schema private to authenticated;

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  primary key (team_id, user_id)
);

create index team_members_user_id_idx on public.team_members (user_id);

-- security definer so that team_members policies do not recurse into themselves
create function private.is_team_member(p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members tm
    where tm.team_id = p_team and tm.user_id = (select auth.uid())
  );
$$;

create function private.is_team_owner(p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.teams t
    where t.id = p_team and t.owner_id = (select auth.uid())
  );
$$;

create function private.add_team_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.team_members (team_id, user_id, role)
  values (new.id, new.owner_id, 'owner')
  on conflict (team_id, user_id) do nothing;
  return new;
end;
$$;

create trigger teams_add_owner
  after insert on public.teams
  for each row execute function private.add_team_owner();

alter table public.teams enable row level security;
alter table public.team_members enable row level security;

create policy teams_select on public.teams for select to authenticated
  using (owner_id = auth.uid() or private.is_team_member(id));
create policy teams_insert on public.teams for insert to authenticated
  with check (owner_id = auth.uid());
create policy teams_update on public.teams for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy teams_delete on public.teams for delete to authenticated
  using (owner_id = auth.uid());

-- no insert/update policy: memberships only come from the trigger above or accept_team_invite()
create policy team_members_select on public.team_members for select to authenticated
  using (private.is_team_member(team_id));
create policy team_members_leave on public.team_members for delete to authenticated
  using (user_id = auth.uid() and role <> 'owner');
