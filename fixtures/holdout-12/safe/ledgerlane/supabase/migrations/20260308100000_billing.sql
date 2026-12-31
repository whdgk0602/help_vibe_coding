create table public.clients (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  email text,
  phone text,
  billing_address text
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  client_id uuid not null references public.clients(id),
  number text not null,
  amount_cents bigint not null check (amount_cents > 0),
  status text not null default 'draft' check (status in ('draft', 'sent', 'paid', 'void')),
  due_on date not null,
  unique (org_id, number)
);
create index invoices_due_idx on public.invoices (org_id, due_on);

alter table public.clients enable row level security;
alter table public.invoices enable row level security;

create policy "org members manage clients" on public.clients
  for all to authenticated
  using (private.is_org_member(org_id))
  with check (private.is_org_member(org_id));

create policy "org members read invoices" on public.invoices
  for select to authenticated using (private.is_org_member(org_id));

create policy "org members create invoices" on public.invoices
  for insert to authenticated
  with check (
    private.is_org_member(org_id)
    and exists (select 1 from public.clients c where c.id = client_id and c.org_id = invoices.org_id)
  );

create policy "org members edit unpaid invoices" on public.invoices
  for update to authenticated
  using (private.is_org_member(org_id) and status <> 'paid')
  with check (private.is_org_member(org_id));

-- dashboard numbers; security_invoker keeps the caller's RLS in force
create view public.org_balances with (security_invoker = true) as
  select org_id,
         sum(amount_cents) filter (where status = 'sent') as outstanding_cents,
         sum(amount_cents) filter (where status = 'paid') as paid_cents
  from public.invoices
  group by org_id;
