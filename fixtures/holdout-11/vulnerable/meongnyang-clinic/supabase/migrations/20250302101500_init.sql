-- 보호자 / 반려동물 / 수의사
create table public.guardians (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  phone text,
  address text,
  created_at timestamptz not null default now()
);

create table public.pets (
  id bigint generated always as identity primary key,
  guardian_id uuid not null references public.guardians (id) on delete cascade,
  name text not null,
  species text not null check (species in ('dog', 'cat', 'etc')),
  memo text,
  created_at timestamptz not null default now()
);

create table public.vets (
  id bigint generated always as identity primary key,
  name text not null,
  specialty text not null,
  intro text
);

alter table public.guardians enable row level security;
alter table public.pets enable row level security;
alter table public.vets enable row level security;

create policy "Anyone can view profiles." on public.guardians
  for select using (true);
create policy "Users can insert their own profile." on public.guardians
  for insert with check (auth.uid() = id);
create policy "Users can update own profile." on public.guardians
  for update using (auth.uid() = id);

create policy "내 반려동물 관리" on public.pets
  for all using (auth.uid() = guardian_id) with check (auth.uid() = guardian_id);

create policy "수의사 소개는 누구나" on public.vets
  for select using (true);
