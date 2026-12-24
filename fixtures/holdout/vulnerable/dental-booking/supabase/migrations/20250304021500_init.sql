-- 바른치과 예약 서비스 초기 스키마

create type public.appointment_status as enum ('requested', 'confirmed', 'done', 'cancelled');

create table public.clinics (
  id bigint generated always as identity primary key,
  name text not null,
  district text not null,
  intro text,
  opens_at time not null default '09:30',
  closes_at time not null default '18:30'
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references auth.users (id) on delete cascade,
  clinic_id bigint not null references public.clinics (id),
  patient_name text not null,
  phone text not null,
  birth_date date,
  symptom text,
  starts_at timestamptz not null,
  status public.appointment_status not null default 'requested',
  created_at timestamptz not null default now()
);

create index appointments_clinic_time_idx on public.appointments (clinic_id, starts_at);

alter table public.clinics enable row level security;
alter table public.appointments enable row level security;

create policy "지점 정보는 누구나 조회" on public.clinics
  for select using (true);

create policy "본인 예약 조회" on public.appointments
  for select to authenticated using (auth.uid() = patient_id);

create policy "본인 예약 등록" on public.appointments
  for insert to authenticated with check (auth.uid() = patient_id);

create policy "본인 예약 취소" on public.appointments
  for delete to authenticated using (auth.uid() = patient_id);
