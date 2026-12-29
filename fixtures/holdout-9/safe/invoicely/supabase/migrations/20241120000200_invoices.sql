create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  number text not null,
  client_name text not null,
  client_email text not null,
  amount_cents integer not null check (amount_cents > 0),
  currency char(3) not null default 'USD',
  status text not null default 'draft' check (status in ('draft', 'sent', 'paid', 'void')),
  due_on date,
  created_at timestamptz not null default now(),
  unique (org_id, number)
);

create table public.billing_events (
  id text primary key,
  type text not null,
  payload jsonb not null,
  received_at timestamptz not null default now()
);

alter table public.invoices enable row level security;
-- webhook log: deliberately no policies, only the secret key can touch it
alter table public.billing_events enable row level security;

create policy "org reads invoices" on public.invoices
  for select to authenticated using (public.has_org_role(org_id));
create policy "org creates drafts" on public.invoices
  for insert to authenticated
  with check (public.has_org_role(org_id) and status = 'draft');
create policy "org edits unpaid invoices" on public.invoices
  for update to authenticated
  using (public.has_org_role(org_id) and status in ('draft', 'sent'))
  with check (public.has_org_role(org_id) and status in ('draft', 'sent', 'void'));
create policy "admins delete drafts" on public.invoices
  for delete to authenticated
  using (public.has_org_role(org_id, '{owner,admin}') and status = 'draft');
