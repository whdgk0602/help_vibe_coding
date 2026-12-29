create type public.org_role as enum ('owner', 'admin', 'member');

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  stripe_customer_id text unique,
  plan text not null default 'free',
  created_at timestamptz not null default now()
);

create table public.memberships (
  org_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.org_role not null default 'member',
  primary key (org_id, user_id)
);
create index memberships_user_id_idx on public.memberships (user_id);

create function public.has_org_role(p_org_id uuid, p_roles public.org_role[] default '{owner,admin,member}')
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.org_id = p_org_id
      and m.user_id = (select auth.uid())
      and m.role = any (p_roles)
  );
$$;

create function public.create_organization(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  insert into public.organizations (name) values (p_name) returning id into v_org;
  insert into public.memberships (org_id, user_id, role) values (v_org, auth.uid(), 'owner');
  return v_org;
end;
$$;

revoke execute on function public.create_organization(text) from public, anon;
grant execute on function public.create_organization(text) to authenticated;

alter table public.organizations enable row level security;
alter table public.memberships enable row level security;

create policy "members read org" on public.organizations
  for select to authenticated using (public.has_org_role(id));
create policy "members read memberships" on public.memberships
  for select to authenticated using (public.has_org_role(org_id));
-- no insert/update/delete policies: membership changes go through create_organization or the server
