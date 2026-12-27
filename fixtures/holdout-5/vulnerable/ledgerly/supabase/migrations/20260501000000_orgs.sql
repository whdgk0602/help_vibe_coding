create type public.org_role as enum ('owner', 'accountant', 'viewer');

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id),
  name text not null,
  plan text not null default 'free'
);

create table public.org_members (
  org_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.org_role not null default 'viewer',
  primary key (org_id, user_id)
);

-- security definer so policies on org_members do not recurse
create or replace function public.is_org_member(_org_id uuid, _user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from org_members m
    where m.org_id = _org_id
  );
$$;

alter table public.organizations enable row level security;
alter table public.org_members enable row level security;

create policy "members read org" on public.organizations
  for select to authenticated using (public.is_org_member(id));
create policy "owner updates org" on public.organizations
  for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "read own membership" on public.org_members
  for select to authenticated using (user_id = auth.uid());
