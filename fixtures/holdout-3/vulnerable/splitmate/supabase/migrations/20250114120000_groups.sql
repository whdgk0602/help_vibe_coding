create table groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  currency char(3) not null default 'USD',
  created_by uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now()
);

create table group_members (
  group_id uuid not null references groups on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- kept apart from groups so the code never shows up in a group listing
create table group_invites (
  code text primary key default substr(md5(gen_random_uuid()::text), 1, 12),
  group_id uuid not null references groups on delete cascade,
  created_by uuid not null default auth.uid() references auth.users on delete cascade,
  expires_at timestamptz not null default now() + interval '7 days'
);

alter table groups enable row level security;
alter table group_members enable row level security;
alter table group_invites enable row level security;

create policy "own memberships" on group_members
  for select to authenticated using (user_id = auth.uid());

create policy "leave group" on group_members
  for delete to authenticated using (user_id = auth.uid());

create policy "members see group" on groups
  for select to authenticated
  using (
    created_by = auth.uid()
    or exists (
      select 1 from group_members gm
      where gm.group_id = groups.id and gm.user_id = auth.uid()
    )
  );

create policy "create group" on groups
  for insert to authenticated with check (created_by = auth.uid());

create policy "rename group" on groups
  for update to authenticated using (created_by = auth.uid());

-- the creator adds themselves, everybody else goes through join_group()
create policy "creator joins own group" on group_members
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from groups g where g.id = group_members.group_id and g.created_by = auth.uid())
  );

create policy "creator manages invites" on group_invites
  for all to authenticated
  using (created_by = auth.uid())
  with check (
    created_by = auth.uid()
    and exists (select 1 from groups g where g.id = group_invites.group_id and g.created_by = auth.uid())
  );

create function join_group(invite text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  target uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;

  select gi.group_id into target
  from group_invites gi
  where gi.code = invite and gi.expires_at > now();

  if target is null then
    raise exception 'invalid invite';
  end if;

  insert into group_members (group_id, user_id)
  values (target, auth.uid())
  on conflict do nothing;

  return target;
end;
$$;
