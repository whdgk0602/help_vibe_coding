create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  number text not null,
  client_name text not null,
  client_email text,
  amount_cents integer not null check (amount_cents > 0),
  due_on date not null,
  paid_at timestamptz,
  reminded_at timestamptz,
  unique (user_id, number)
);

alter table public.invoices enable row level security;

create policy "invoices: owner reads" on public.invoices
  for select using (auth.uid() = user_id);
create policy "invoices: owner inserts" on public.invoices
  for insert with check (auth.uid() = user_id);
create policy "invoices: owner updates" on public.invoices
  for update using (auth.uid() = user_id);
-- paid invoices are kept for bookkeeping
create policy "invoices: owner deletes unpaid" on public.invoices
  for delete using (auth.uid() = user_id and paid_at is null);
