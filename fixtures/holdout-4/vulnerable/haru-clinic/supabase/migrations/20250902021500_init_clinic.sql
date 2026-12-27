-- 하루의원 예약 시스템 기본 테이블

create table public.patients (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  phone text not null,
  birth_date date,
  created_at timestamptz not null default now()
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete cascade,
  doctor_name text not null,
  starts_at timestamptz not null,
  symptom text,
  contact_phone text not null,
  status text not null default 'requested'
    check (status in ('requested', 'confirmed', 'cancelled', 'done')),
  created_at timestamptz not null default now()
);

create index appointments_starts_at_idx on public.appointments (starts_at);

alter table public.patients enable row level security;
alter table public.appointments enable row level security;

create policy "환자 본인 정보 조회" on public.patients
  for select to authenticated using (id = auth.uid());
create policy "환자 본인 정보 등록" on public.patients
  for insert to authenticated with check (id = auth.uid());
create policy "환자 본인 정보 수정" on public.patients
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "본인 예약 조회" on public.appointments
  for select to authenticated using (patient_id = auth.uid());
create policy "본인 예약 신청" on public.appointments
  for insert to authenticated with check (patient_id = auth.uid());
create policy "본인 예약 변경" on public.appointments
  for update to authenticated using (patient_id = auth.uid()) with check (patient_id = auth.uid());
