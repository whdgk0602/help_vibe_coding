create schema if not exists private;
grant usage on schema private to authenticated, service_role;

create type public.org_role as enum ('owner', 'manager', 'staff');

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.org_members (
  org_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.org_role not null default 'staff',
  display_name text not null default '',
  primary key (org_id, user_id)
);
create index org_members_user_idx on public.org_members (user_id);

-- SECURITY DEFINER so that policies on org_members can use them without recursion
create function private.is_member(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.org_members m
    where m.org_id = p_org and m.user_id = (select auth.uid())
  );
$$;

create function private.has_role(p_org uuid, variadic p_roles public.org_role[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.org_members m
    where m.org_id = p_org and m.user_id = (select auth.uid()) and m.role = any (p_roles)
  );
$$;

create function private.add_creator_as_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.org_members (org_id, user_id, role) values (new.id, new.created_by, 'owner');
  return new;
end;
$$;

create trigger organizations_add_creator
  after insert on public.organizations
  for each row execute function private.add_creator_as_owner();

alter table public.organizations enable row level security;
alter table public.org_members enable row level security;

create policy organizations_select on public.organizations for select to authenticated
  using (created_by = (select auth.uid()) or private.is_member(id));
create policy organizations_insert on public.organizations for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy organizations_update on public.organizations for update to authenticated
  using (private.has_role(id, 'owner')) with check (private.has_role(id, 'owner'));

create policy org_members_select on public.org_members for select to authenticated
  using (private.is_member(org_id));
create policy org_members_update on public.org_members for update to authenticated
  using (private.has_role(org_id, 'owner')) with check (private.has_role(org_id, 'owner'));

-- Nobody moves a row to another org or person. New members only come in through accept_invitation().
revoke update on public.organizations from anon, authenticated;
grant update (name) on public.organizations to authenticated;
revoke update on public.org_members from anon, authenticated;
grant update (role, display_name) on public.org_members to authenticated;
