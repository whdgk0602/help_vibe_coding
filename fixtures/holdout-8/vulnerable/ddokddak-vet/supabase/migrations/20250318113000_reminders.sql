-- 예약 하루 전 알림 문자
alter table public.appointments add column reminded_at timestamptz;

create table public.reminder_logs (
  id bigint generated always as identity primary key,
  appointment_id uuid not null references public.appointments (id) on delete cascade,
  result text not null,
  sent_at timestamptz not null default now()
);
alter table public.reminder_logs enable row level security;
-- reminder_logs 는 서버(service role)에서만 사용하므로 정책 없음

create index appointments_visit_idx on public.appointments (visit_at) where reminded_at is null;

-- 크론에서 전체 예약을 읽고 reminded_at 을 갱신해야 함
create policy "Service role can manage appointments" on public.appointments
  for all
  using (true)
  with check (true);
