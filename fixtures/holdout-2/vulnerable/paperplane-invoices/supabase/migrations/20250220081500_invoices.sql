create table invoices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations on delete cascade,
  created_by uuid not null references auth.users on delete cascade,
  number text not null,
  customer_name text not null,
  customer_email text not null,
  billing_address text,
  amount_cents bigint not null default 0,
  status text not null default 'draft' check (status in ('draft', 'sent', 'paid', 'void')),
  due_date date,
  public_token uuid not null default gen_random_uuid(),
  created_at timestamptz default now()
);

create unique index invoices_public_token_key on invoices (public_token);

alter table invoices enable row level security;

create policy "Members can view invoices" on invoices
  for select to authenticated using (is_org_member(org_id));

-- customers open /i/<token> without an account
create policy "Anyone with the link can view an invoice" on invoices
  for select using (public_token is not null);

create policy "Members can create invoices" on invoices
  for insert to authenticated with check (created_by = auth.uid() and is_org_member(org_id));

create policy "Members can update invoices" on invoices
  for update to authenticated using (is_org_member(org_id)) with check (is_org_member(org_id));

create policy "Creators can delete drafts" on invoices
  for delete to authenticated using (created_by = auth.uid() and status = 'draft');
