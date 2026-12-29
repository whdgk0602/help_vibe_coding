create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  paid_by uuid not null default auth.uid() references auth.users (id),
  amount numeric(12, 2) not null check (amount > 0),
  memo text not null default '',
  spent_on date not null default current_date
);
create index expenses_household_idx on public.expenses (household_id, spent_on desc);

-- encrypted access tokens for the bank sync provider; server only
create table public.bank_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  institution text not null,
  provider_item_id text not null unique,
  access_token text not null,
  needs_relink boolean not null default false
);

alter table public.expenses enable row level security;
alter table public.bank_links enable row level security;
revoke all on table public.bank_links from anon, authenticated;

create policy "household sees expenses" on public.expenses for select to authenticated
  using (household_id in (select private.my_household_ids()));
create policy "payer adds" on public.expenses for insert to authenticated
  with check (paid_by = (select auth.uid()) and household_id in (select private.my_household_ids()));
create policy "payer edits" on public.expenses for update to authenticated
  using (paid_by = (select auth.uid()))
  with check (paid_by = (select auth.uid()) and household_id in (select private.my_household_ids()));
create policy "payer deletes" on public.expenses for delete to authenticated
  using (paid_by = (select auth.uid()));
