alter table public.appointments add column reminded_at timestamptz;
create index appointments_visit_idx on public.appointments (visit_at) where reminded_at is null;
