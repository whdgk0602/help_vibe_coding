create table public.subscriptions (
  account_id uuid primary key references public.accounts (id) on delete cascade,
  plan_id text not null default 'free' references public.plans (id),
  stripe_customer_id text unique,
  billing_email text,
  status text not null default 'active',
  updated_at timestamptz not null default now()
);

-- Every processed Stripe event, so retries are idempotent
create table public.stripe_events (
  event_id text primary key,
  type text not null,
  customer_email text,
  received_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;
alter table public.stripe_events enable row level security;

create policy subscriptions_read_self on public.subscriptions
  for select to authenticated using ((select auth.uid()) = account_id);

create policy "service role manages subscriptions" on public.subscriptions
  for all to service_role using (true) with check (true);
create policy "service role manages stripe events" on public.stripe_events
  for all to service_role using (true) with check (true);
