create table public.doctors (
  id serial primary key,
  name text not null,
  department text not null,
  introduction text
);

create table public.patients (
  patient_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  birth_date date not null,
  phone text not null,
  address text
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  doctor_id integer not null references public.doctors (id),
  starts_at timestamptz not null,
  symptoms text,
  status text not null default 'requested' check (status in ('requested', 'confirmed', 'done', 'cancelled')),
  reminded_at timestamptz
);

-- 진료 기록은 병원 내부 시스템이 서비스 키로 넣는다
create table public.medical_notes (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references auth.users (id) on delete cascade,
  appointment_id uuid references public.appointments (id) on delete set null,
  diagnosis text not null,
  prescription text,
  created_at timestamptz not null default now()
);
