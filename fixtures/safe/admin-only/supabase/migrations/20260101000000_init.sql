create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id),
  reason text not null
);
alter table public.admins enable row level security;
alter table public.reports enable row level security;
create policy "see self" on public.admins for select to authenticated using (user_id = auth.uid());
create policy "admins read reports" on public.reports for select to authenticated
  using (exists (select 1 from public.admins a where a.user_id = auth.uid()));
create policy "send report" on public.reports for insert to authenticated with check (reporter_id = auth.uid());
