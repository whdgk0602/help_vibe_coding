create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  created_by uuid not null references auth.users (id),
  invoice_no text not null,
  client_name text not null,
  client_email text not null,
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'draft' check (status in ('draft', 'sent', 'paid', 'void')),
  created_at timestamptz not null default now(),
  unique (org_id, invoice_no)
);

alter table public.invoices enable row level security;

create policy "org members read invoices" on public.invoices
  for select to authenticated using (public.is_org_member(org_id));

create policy "org members create invoices" on public.invoices
  for insert to authenticated
  with check (created_by = auth.uid() and public.is_org_member(org_id));

create policy "org members update invoices" on public.invoices
  for update to authenticated
  using (public.is_org_member(org_id))
  with check (public.is_org_member(org_id));
