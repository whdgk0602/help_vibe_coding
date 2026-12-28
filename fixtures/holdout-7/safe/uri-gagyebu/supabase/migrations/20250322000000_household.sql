create schema if not exists private;
grant usage on schema private to authenticated;

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table public.household_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  email text not null check (email = lower(email)),
  created_at timestamptz not null default now(),
  unique (household_id, email)
);

create table public.entries (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  spent_on date not null default current_date,
  category text not null,
  amount integer not null,
  memo text
);

-- 정책끼리 서로 참조하면 재귀가 생겨서 함수로 분리
create function private.my_household_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select hm.household_id from public.household_members hm where hm.user_id = auth.uid()
$$;

revoke all on function private.my_household_ids() from public;
grant execute on function private.my_household_ids() to authenticated;
