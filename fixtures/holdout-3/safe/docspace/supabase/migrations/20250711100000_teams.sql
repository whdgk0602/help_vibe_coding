create type public.team_role as enum ('admin', 'member');

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.team_members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.team_role not null default 'member',
  primary key (team_id, user_id)
);

create table public.team_invites (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  invited_by uuid not null references auth.users (id) on delete cascade,
  email text not null,
  token uuid not null unique default gen_random_uuid(),
  accepted_at timestamptz
);

-- membership lookups live outside the policies, otherwise team_members recurses
create function public.has_team_role(target_team uuid, wanted public.team_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.team_members tm
    where tm.team_id = target_team
      and tm.user_id = auth.uid()
      and tm.role = any (wanted)
  );
$$;

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_invites enable row level security;

create policy teams_select on public.teams for select to authenticated
  using (created_by = auth.uid() or public.has_team_role(id, '{admin,member}'));
create policy teams_update on public.teams for update to authenticated
  using (created_by = auth.uid()) with check (created_by = auth.uid());

-- no insert/update policy: rows come from create_team() and accept_invite()
create policy members_select on public.team_members for select to authenticated
  using (public.has_team_role(team_id, '{admin,member}'));
create policy members_leave on public.team_members for delete to authenticated
  using (user_id = auth.uid());

create policy invites_select on public.team_invites for select to authenticated
  using (invited_by = auth.uid());
create policy invites_insert on public.team_invites for insert to authenticated
  with check (invited_by = auth.uid() and public.has_team_role(team_id, '{admin}'));
create policy invites_delete on public.team_invites for delete to authenticated
  using (invited_by = auth.uid());

create function public.create_team(team_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  insert into public.teams (name, created_by) values (team_name, auth.uid()) returning id into new_id;
  insert into public.team_members (team_id, user_id, role) values (new_id, auth.uid(), 'admin');
  return new_id;
end;
$$;

create function public.accept_invite(invite_token uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  joined uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  update public.team_invites i
     set accepted_at = now()
   where i.token = invite_token
     and i.accepted_at is null
     and lower(i.email) = lower(auth.jwt() ->> 'email')
  returning i.team_id into joined;

  if joined is null then
    raise exception 'invite not found';
  end if;

  insert into public.team_members (team_id, user_id)
  values (joined, auth.uid())
  on conflict do nothing;
  return joined;
end;
$$;
