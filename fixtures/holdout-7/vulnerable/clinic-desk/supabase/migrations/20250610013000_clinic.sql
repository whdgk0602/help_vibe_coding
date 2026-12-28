create type public.appointment_status as enum ('requested', 'confirmed', 'done', 'no_show');

create table public.patients (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null,
  phone text not null,
  birth_date date not null,
  created_at timestamptz not null default now()
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references auth.users on delete cascade,
  starts_at timestamptz not null,
  symptom text,
  contact_phone text not null,
  status public.appointment_status not null default 'requested'
);

alter table public.patients enable row level security;
alter table public.appointments enable row level security;

-- 환자 본인
create policy patients_self_select on public.patients
  for select to authenticated using (id = (select auth.uid()));
create policy patients_self_insert on public.patients
  for insert to authenticated with check (id = (select auth.uid()));
create policy patients_self_update on public.patients
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy appointments_self_select on public.appointments
  for select to authenticated using (patient_id = (select auth.uid()));
create policy appointments_self_insert on public.appointments
  for insert to authenticated
  with check (patient_id = (select auth.uid()) and status = 'requested');
