create schema if not exists private;
grant usage on schema private to authenticated;

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null default auth.uid() references auth.users (id)
);

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  primary key (team_id, user_id)
);

create function private.is_team_member(p_team_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.team_members m
    where m.team_id = p_team_id and m.user_id = (select auth.uid())
  );
$$;

create function private.is_team_owner(p_team_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.team_members m
    where m.team_id = p_team_id and m.user_id = (select auth.uid()) and m.role = 'owner'
  );
$$;

create function private.add_creator_as_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.team_members (team_id, user_id, role) values (new.id, new.created_by, 'owner');
  return new;
end;
$$;

create trigger teams_add_owner after insert on public.teams
  for each row execute function private.add_creator_as_owner();

alter table public.teams enable row level security;
alter table public.team_members enable row level security;

create policy teams_read on public.teams for select to authenticated
  using (created_by = (select auth.uid()) or private.is_team_member(id));
create policy teams_create on public.teams for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy teams_rename on public.teams for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));

create policy members_read on public.team_members for select to authenticated
  using (private.is_team_member(team_id));
-- members are only added by the trigger above and by accept_invite()
