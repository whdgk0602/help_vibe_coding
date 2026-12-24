create table trips (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  currency char(3) not null default 'EUR',
  invite_code text not null unique default substr(md5(random()::text), 1, 10),
  created_at timestamptz not null default now()
);

create table trip_members (
  trip_id uuid not null references trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);

alter table trips enable row level security;
alter table trip_members enable row level security;

create policy "members see their memberships"
  on trip_members for select to authenticated
  using (user_id = (select auth.uid()));

create policy "leave a trip"
  on trip_members for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "owner and members see trip"
  on trips for select to authenticated
  using (
    owner_id = (select auth.uid())
    or id in (select tm.trip_id from trip_members tm where tm.user_id = (select auth.uid()))
  );

create policy "owner renames trip"
  on trips for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- trips are created and joined through these functions
create function create_trip(p_title text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  insert into public.trips (owner_id, title) values (auth.uid(), p_title) returning id into new_id;
  insert into public.trip_members (trip_id, user_id) values (new_id, auth.uid());
  return new_id;
end;
$$;

create function join_trip(p_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  found_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  select id into found_id from public.trips where invite_code = p_code;
  if found_id is null then
    raise exception 'invalid code';
  end if;
  insert into public.trip_members (trip_id, user_id) values (found_id, auth.uid())
  on conflict do nothing;
  return found_id;
end;
$$;
