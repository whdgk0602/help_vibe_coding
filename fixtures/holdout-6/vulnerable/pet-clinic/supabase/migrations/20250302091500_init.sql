-- 동물병원 예약 서비스 초기 스키마
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  phone text,
  created_at timestamptz not null default now()
);

create table public.pets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  species text not null check (species in ('dog', 'cat', 'etc')),
  birth_date date,
  created_at timestamptz not null default now()
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references auth.users (id) on delete cascade,
  pet_id uuid not null references public.pets (id) on delete cascade,
  guardian_phone text not null,
  symptom text,
  status text not null default 'requested' check (status in ('requested', 'confirmed', 'cancelled')),
  reserved_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.pets enable row level security;
alter table public.appointments enable row level security;

create policy "본인 프로필 조회" on public.profiles for select using (auth.uid() = id);
create policy "본인 프로필 생성" on public.profiles for insert with check (auth.uid() = id);
create policy "본인 프로필 수정" on public.profiles for update using (auth.uid() = id);

create policy "본인 반려동물 관리" on public.pets
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

-- 달력에 예약된 시간을 표시하려고 열어둠
create policy "Enable read access for all users" on public.appointments
  for select using (true);
create policy "예약 등록" on public.appointments
  for insert to authenticated
  with check (
    guardian_id = auth.uid()
    and exists (select 1 from public.pets p where p.id = appointments.pet_id and p.owner_id = auth.uid())
  );
