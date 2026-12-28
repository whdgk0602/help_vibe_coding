create type public.subscription_status as enum ('trialing', 'active', 'past_due', 'canceled');

create table public.plans (
  id text primary key,
  name text not null,
  monthly_price_cents integer not null,
  project_limit integer not null
);

-- maps users to Stripe customers, service role only (no policies on purpose)
create table public.customers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text not null unique
);

create table public.subscriptions (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_id text not null references public.plans (id),
  status public.subscription_status not null,
  current_period_end timestamptz not null
);

alter table public.plans enable row level security;
alter table public.customers enable row level security;
alter table public.subscriptions enable row level security;

create policy "Plans are shown on the pricing page" on public.plans for select using (true);
create policy "Own subscription" on public.subscriptions for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Service role writes subscriptions" on public.subscriptions
  for all to service_role using (true) with check (true);

insert into public.plans (id, name, monthly_price_cents, project_limit) values
  ('hobby', 'Hobby', 0, 1), ('pro', 'Pro', 1200, 20)
on conflict (id) do nothing;
