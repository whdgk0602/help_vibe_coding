create table if not exists donations (
  id uuid primary key default gen_random_uuid(),
  donor_id uuid not null references auth.users on delete cascade,
  amount int not null check (amount >= 1000),
  message text,
  receipt_email text,
  created_at timestamptz default now()
);

alter table donations enable row level security;

create policy "donations_own" on donations
  for all to authenticated
  using (donor_id = auth.uid())
  with check (true);
