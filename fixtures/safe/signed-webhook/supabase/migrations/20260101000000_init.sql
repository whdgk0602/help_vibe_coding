create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  stripe_id text unique,
  status text not null
);
alter table public.subscriptions enable row level security;
create policy "read own" on public.subscriptions for select to authenticated using (auth.uid() = user_id);
