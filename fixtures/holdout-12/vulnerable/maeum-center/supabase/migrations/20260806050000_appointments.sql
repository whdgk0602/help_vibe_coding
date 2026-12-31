create type public.appointment_status as enum ('requested', 'confirmed', 'cancelled');

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references auth.users on delete cascade,
  counselor_id int not null references public.counselor_profiles (id),
  starts_at timestamptz not null,
  status public.appointment_status not null default 'requested',
  request_note text,
  created_at timestamptz not null default now()
);

alter table public.appointments enable row level security;

create policy "내 예약 보기" on public.appointments
  for select to authenticated using (client_id = auth.uid());

-- 신청은 항상 '요청' 상태로만. 확정은 센터에서 처리
create policy "예약 신청" on public.appointments
  for insert to authenticated with check (status = 'requested');

create policy "내 예약 취소" on public.appointments
  for update to authenticated
  using (client_id = auth.uid() and status <> 'cancelled')
  with check (client_id = auth.uid() and status = 'cancelled');
