-- 하루한의원 예약 시스템
create table public.doctors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  specialty text not null,
  intro text,
  sort_order int not null default 0
);

create type public.reservation_status as enum ('requested', 'confirmed', 'done', 'cancelled');

create table public.reservations (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references auth.users (id) on delete cascade,
  doctor_id uuid not null references public.doctors (id),
  visit_at timestamptz not null,
  patient_name text not null,
  phone text not null,
  symptom text,
  status public.reservation_status not null default 'requested',
  created_at timestamptz not null default now()
);

create index reservations_patient_idx on public.reservations (patient_id);
create index reservations_visit_idx on public.reservations (doctor_id, visit_at);

alter table public.doctors enable row level security;
alter table public.reservations enable row level security;

create policy "의료진 소개는 누구나 조회" on public.doctors
  for select using (true);

create policy "본인 예약 조회" on public.reservations
  for select to authenticated using (auth.uid() = patient_id);

create policy "본인 예약 등록" on public.reservations
  for insert to authenticated
  with check (auth.uid() = patient_id and status = 'requested');

create policy "확정 전 예약 변경" on public.reservations
  for update to authenticated
  using (auth.uid() = patient_id and status = 'requested')
  with check (auth.uid() = patient_id and status in ('requested', 'cancelled'));
