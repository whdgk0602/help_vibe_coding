create type public.appointment_status as enum ('requested', 'confirmed', 'done', 'cancelled');

create table public.appointments (
  id bigint generated always as identity primary key,
  guardian_id uuid not null references public.guardians (id) on delete cascade,
  pet_id bigint not null references public.pets (id) on delete cascade,
  vet_id bigint not null references public.vets (id),
  starts_at timestamptz not null,
  symptom text,
  status public.appointment_status not null default 'requested',
  created_at timestamptz not null default now()
);

create index appointments_guardian_idx on public.appointments (guardian_id, starts_at desc);

alter table public.appointments enable row level security;

create policy "내 예약 조회" on public.appointments
  for select using (auth.uid() = guardian_id);
create policy "로그인하면 예약 가능" on public.appointments
  for insert with check (auth.uid() is not null);
create policy "내 예약 변경" on public.appointments
  for update using (auth.uid() = guardian_id);
