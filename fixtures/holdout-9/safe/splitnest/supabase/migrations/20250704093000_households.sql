create schema if not exists private;
grant usage on schema private to authenticated;

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create function private.my_household_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select household_id from public.household_members where user_id = (select auth.uid())
$$;

create function private.add_creator()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.household_members (household_id, user_id) values (new.id, new.created_by);
  return new;
end
$$;

create trigger households_add_creator
  after insert on public.households
  for each row execute function private.add_creator();

alter table public.households enable row level security;
alter table public.household_members enable row level security;

create policy "see my households" on public.households for select to authenticated
  using (created_by = (select auth.uid()) or id in (select private.my_household_ids()));
create policy "start a household" on public.households for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy "creator renames" on public.households for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));

create policy "see housemates" on public.household_members for select to authenticated
  using (household_id in (select private.my_household_ids()));
create policy "leave" on public.household_members for delete to authenticated
  using (user_id = (select auth.uid()));
