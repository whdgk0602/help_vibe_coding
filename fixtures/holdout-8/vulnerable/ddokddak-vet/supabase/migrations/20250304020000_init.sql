-- 똑딱동물병원 초기 스키마
create type appointment_status as enum ('requested', 'confirmed', 'done', 'canceled');

create table public.clinics (
  id bigint generated always as identity primary key,
  name text not null,
  region text not null,
  opening_hours text not null default '09:00-18:00'
);

create table public.pets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  species text not null check (species in ('dog', 'cat', 'etc')),
  birth_year int check (birth_year between 1990 and 2100)
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  pet_id uuid not null references public.pets (id) on delete cascade,
  clinic_id bigint not null references public.clinics (id),
  guardian_phone text not null,
  symptoms text,
  visit_at timestamptz not null,
  status appointment_status not null default 'requested',
  created_at timestamptz not null default now()
);

alter table public.clinics enable row level security;
alter table public.pets enable row level security;
alter table public.appointments enable row level security;

create policy "병원 목록은 누구나 조회" on public.clinics for select using (true);

create policy "내 반려동물만" on public.pets
  for all using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create policy "내 예약 조회" on public.appointments
  for select using (auth.uid() = user_id);
create policy "내 예약 등록" on public.appointments
  for insert with check (auth.uid() = user_id);
create policy "내 예약 변경" on public.appointments
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

insert into public.clinics (name, region) values
  ('튼튼동물병원', '서울 마포'), ('행복동물의료센터', '경기 성남');
