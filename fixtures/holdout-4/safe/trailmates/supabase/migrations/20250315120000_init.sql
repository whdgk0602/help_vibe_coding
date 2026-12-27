create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'New hiker',
  bio text,
  phone text,
  emergency_contact text,
  joined_at timestamptz not null default now()
);

create table public.hikes (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  region text not null,
  difficulty smallint not null check (difficulty between 1 and 5),
  starts_at timestamptz not null,
  visibility text not null default 'public' check (visibility in ('public', 'draft'))
);

alter table public.profiles enable row level security;
alter table public.hikes enable row level security;

create policy "Public profiles are viewable by everyone." on public.profiles
  for select using (true);
create policy "Users can insert their own profile." on public.profiles
  for insert with check (auth.uid() = user_id);
create policy "Users can update own profile." on public.profiles
  for update using (auth.uid() = user_id);

create policy "Public hikes are viewable by everyone." on public.hikes
  for select using (visibility = 'public' or auth.uid() = host_id);
create policy "Hosts manage their hikes." on public.hikes
  for all to authenticated
  using (auth.uid() = host_id) with check (auth.uid() = host_id);
