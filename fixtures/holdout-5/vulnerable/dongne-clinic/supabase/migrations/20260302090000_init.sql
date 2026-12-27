create table public.clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  district text not null,
  open_hours text not null default '09:00-18:00'
);

create table public.clinic_staff (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references public.clinics (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  position text not null default 'nurse' check (position in ('doctor', 'nurse', 'desk')),
  unique (clinic_id, user_id)
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics (id),
  patient_id uuid not null references auth.users (id) on delete cascade,
  patient_name text not null,
  phone text not null,
  symptom text,
  visit_at timestamptz not null,
  status text not null default 'requested' check (status in ('requested', 'confirmed', 'done', 'cancelled')),
  created_at timestamptz not null default now()
);

alter table public.clinics enable row level security;
alter table public.clinic_staff enable row level security;
alter table public.appointments enable row level security;

create policy "병원 목록은 누구나" on public.clinics for select using (true);
create policy "내 직원 정보" on public.clinic_staff for select to authenticated using (user_id = auth.uid());

create policy "환자 본인 조회" on public.appointments for select to authenticated using (patient_id = auth.uid());
create policy "환자 본인 예약" on public.appointments for insert to authenticated with check (patient_id = auth.uid());
