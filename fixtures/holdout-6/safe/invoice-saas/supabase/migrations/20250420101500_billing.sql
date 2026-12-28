create type public.subscription_status as enum ('trialing', 'active', 'past_due', 'canceled');

create table public.plans (
  id text primary key,
  name text not null,
  monthly_price_cents integer not null check (monthly_price_cents >= 0),
  active boolean not null default true
);

insert into public.plans (id, name, monthly_price_cents) values
  ('free', 'Free', 0),
  ('pro', 'Pro', 1900);

create table public.customers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text unique,
  billing_email text not null
);

create table public.subscriptions (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_id text not null references public.plans (id),
  status public.subscription_status not null,
  current_period_end timestamptz
);

create table public.stripe_events (
  id text primary key,
  type text not null,
  payload jsonb not null,
  received_at timestamptz not null default now()
);

alter table public.plans enable row level security;
alter table public.customers enable row level security;
alter table public.subscriptions enable row level security;
alter table public.stripe_events enable row level security;

create policy "Active plans are public" on public.plans for select using (active);

create policy "Read own customer" on public.customers
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Read own subscriptions" on public.subscriptions
  for select to authenticated using (user_id = (select auth.uid()));

-- Only the webhook writes billing data
create policy "Service role manages events" on public.stripe_events
  for all to service_role using (true) with check (true);
revoke all on public.stripe_events from anon, authenticated;
revoke insert, update, delete on public.customers, public.subscriptions from anon, authenticated;
