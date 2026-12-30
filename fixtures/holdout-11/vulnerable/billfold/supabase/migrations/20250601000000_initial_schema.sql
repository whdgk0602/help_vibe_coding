create type public.invoice_status as enum ('draft', 'sent', 'paid', 'void');

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  email text not null,
  billing_address text,
  created_at timestamptz not null default now()
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete restrict,
  number text not null,
  status public.invoice_status not null default 'draft',
  bill_to_email text not null,
  bill_to_address text,
  total_cents integer not null default 0 check (total_cents >= 0),
  due_on date not null,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, number)
);

alter table public.clients enable row level security;
alter table public.invoices enable row level security;

create policy "Own clients" on public.clients
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Own invoices" on public.invoices
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
