create table expenses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations on delete cascade,
  submitted_by uuid not null references auth.users on delete cascade,
  amount_cents bigint not null,
  category text not null default 'other',
  description text,
  spent_on date not null default current_date
);

alter table expenses enable row level security;

create policy "Users manage their own expenses" on expenses
  for all to authenticated
  using (submitted_by = auth.uid())
  with check (true);

create policy "Org admins can view expenses" on expenses
  for select to authenticated using (is_org_admin(org_id));

-- reminder emails, shared by the whole app
create table email_templates (
  slug text primary key,
  subject text not null,
  body text not null,
  updated_at timestamptz not null default now()
);

insert into email_templates (slug, subject, body) values
  ('invoice_sent', 'You have a new invoice', 'Hi {name}, your invoice {number} is ready.'),
  ('invoice_overdue', 'Invoice overdue', 'Hi {name}, invoice {number} is past its due date.');

alter table email_templates enable row level security;

create policy "Read templates" on email_templates for select to authenticated using (true);
create policy "Edit templates" on email_templates for update to authenticated using (true) with check (true);
