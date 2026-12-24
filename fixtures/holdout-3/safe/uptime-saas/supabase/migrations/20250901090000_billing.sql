create table public.plans (
  id text primary key,
  name text not null,
  price_cents integer not null,
  monitor_limit integer not null,
  stripe_price_id text
);

insert into public.plans (id, name, price_cents, monitor_limit) values
  ('free', 'Free', 0, 3),
  ('pro', 'Pro', 1200, 50);

create table public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan_id text not null default 'free' references public.plans (id),
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  status text not null default 'active',
  current_period_end timestamptz
);

-- processed Stripe event ids, only touched by the webhook
create table public.stripe_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now()
);

alter table public.plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.stripe_events enable row level security;

create policy "Plans are public" on public.plans
  for select to anon, authenticated using (true);

create policy "Read own subscription" on public.subscriptions
  for select to authenticated using ((select auth.uid()) = user_id);

-- users never write billing state themselves
create policy "Backend manages subscriptions" on public.subscriptions
  as permissive for all to service_role using (true) with check (true);
create policy "Backend manages events" on public.stripe_events
  as permissive for all to service_role using (true) with check (true);
