create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references auth.users on delete cascade,
  created_at timestamptz default now()
);

create table org_members (
  org_id uuid not null references organizations on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  is_admin boolean not null default false,
  primary key (org_id, user_id)
);

create or replace function is_org_member(target_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from org_members where org_id = target_org and user_id = auth.uid()
  );
$$;

create or replace function is_org_admin(target_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from org_members where org_id = target_org and user_id = auth.uid() and is_admin
  );
$$;

create or replace function create_organization(org_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  new_org uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  insert into organizations (name, created_by) values (org_name, auth.uid()) returning id into new_org;
  insert into org_members (org_id, user_id, is_admin) values (new_org, auth.uid(), true);
  return new_org;
end;
$$;

alter table organizations enable row level security;
alter table org_members enable row level security;

create policy "Members can view their organization" on organizations
  for select using (is_org_member(id));
create policy "Admins can rename their organization" on organizations
  for update using (is_org_admin(id));

create policy "Members can view teammates" on org_members
  for select using (is_org_member(org_id));
