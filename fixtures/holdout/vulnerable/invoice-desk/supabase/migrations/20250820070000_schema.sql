begin;

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  company text not null,
  contact_email text not null,
  tax_id text,
  billing_address text,
  created_at timestamptz not null default now()
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete restrict,
  number text not null,
  customer_email text not null,
  total numeric(12, 2) not null default 0,
  status text not null default 'draft' check (status in ('draft', 'sent', 'paid', 'void')),
  due_on date,
  last_reminded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, number)
);

create policy "customers: owner select" on public.customers for select using (auth.uid() = user_id);
create policy "customers: owner insert" on public.customers for insert with check (auth.uid() = user_id);
create policy "customers: owner update" on public.customers for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "customers: owner delete" on public.customers for delete using (auth.uid() = user_id);

create policy "invoices: owner select" on public.invoices for select using (auth.uid() = user_id);
create policy "invoices: owner insert" on public.invoices for insert with check (auth.uid() = user_id);
create policy "invoices: owner update" on public.invoices for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "invoices: owner delete" on public.invoices for delete using (auth.uid() = user_id);

alter table public.invoices enable row level security;

commit;
