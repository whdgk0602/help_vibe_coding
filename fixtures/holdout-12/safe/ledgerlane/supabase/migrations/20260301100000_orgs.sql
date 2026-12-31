create schema if not exists private;
grant usage on schema private to authenticated;

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  name text not null,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  stripe_customer_id text unique,
  created_at timestamptz not null default now()
);

create table public.org_members (
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  primary key (org_id, user_id)
);

-- security definer so policies on org_members can call it without recursing
create function private.is_org_member(target_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.org_members m
    where m.org_id = target_org
      and m.user_id = (select auth.uid())
  );
$$;
revoke execute on function private.is_org_member(uuid) from public;
grant execute on function private.is_org_member(uuid) to authenticated;

alter table public.organizations enable row level security;
alter table public.org_members enable row level security;

create policy "members can view their org" on public.organizations
  for select to authenticated
  using (owner_id = (select auth.uid()) or private.is_org_member(id));

create policy "members can view the roster" on public.org_members
  for select to authenticated
  using (private.is_org_member(org_id));

-- Orgs are only created here, so the owner row and the membership always go together.
create function public.create_organization(org_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  new_org uuid;
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  insert into public.organizations (owner_id, name) values (uid, org_name) returning id into new_org;
  insert into public.org_members (org_id, user_id, role) values (new_org, uid, 'owner');
  return new_org;
end;
$$;
revoke execute on function public.create_organization(text) from public, anon;
grant execute on function public.create_organization(text) to authenticated;
