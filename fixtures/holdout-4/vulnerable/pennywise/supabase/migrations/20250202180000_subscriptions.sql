create type public.subscription_status as enum ('trialing', 'active', 'past_due', 'canceled');

create table public.subscriptions (
  id uuid default gen_random_uuid() primary key,
  user_id uuid not null unique references auth.users on delete cascade,
  stripe_customer_id text,
  billing_email text,
  plan text not null default 'free',
  status public.subscription_status not null default 'trialing',
  current_period_end timestamp with time zone,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table public.subscriptions enable row level security;

create policy "Users can view own subscription" on public.subscriptions
  for select using (auth.uid() = user_id);

-- Stripe webhook writes with the service role
create policy "Service role can manage subscriptions" on public.subscriptions
  for all using (true) with check (true);
