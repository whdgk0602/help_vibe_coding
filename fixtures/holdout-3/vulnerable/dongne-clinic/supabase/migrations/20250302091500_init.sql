-- 환자 / 예약 / 진료시간
create table public.patients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null,
  phone text not null,
  birth_date date not null,
  memo text,
  created_at timestamptz not null default now()
);

create table public.appointments (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  patient_id uuid not null references public.patients (id) on delete cascade,
  scheduled_at timestamptz not null,
  symptoms text,
  contact_phone text not null,
  status text not null default 'requested'
    check (status in ('requested', 'confirmed', 'done', 'cancelled')),
  created_at timestamptz not null default now()
);

create index appointments_scheduled_at_idx on public.appointments (scheduled_at);

create table public.clinic_hours (
  weekday smallint primary key check (weekday between 0 and 6),
  open_at time not null default '09:00',
  close_at time not null default '18:00',
  is_closed boolean not null default false
);

insert into public.clinic_hours (weekday, is_closed)
select d, d = 0 from generate_series(0, 6) as d;

alter table public.patients enable row level security;
alter table public.appointments enable row level security;
alter table public.clinic_hours enable row level security;

create policy "본인 환자정보 조회" on public.patients
  for select to authenticated using (user_id = auth.uid());
create policy "본인 환자정보 등록" on public.patients
  for insert to authenticated with check (user_id = auth.uid());
create policy "본인 환자정보 수정" on public.patients
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "본인 예약 조회" on public.appointments
  for select to authenticated using (user_id = auth.uid());
create policy "본인 예약 등록" on public.appointments
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.patients p
      where p.id = appointments.patient_id and p.user_id = auth.uid()
    )
  );

create policy "진료시간은 누구나 조회" on public.clinic_hours
  for select using (true);
