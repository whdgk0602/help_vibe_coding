create table public.usage_events (
  id bigint generated always as identity primary key,
  account_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (name ~ '^[a-z][a-z0-9_.]*$'),
  properties jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

create index usage_events_account_time on public.usage_events (account_id, occurred_at desc);

alter table public.usage_events enable row level security;

create policy usage_read_self on public.usage_events
  for select to authenticated using ((select auth.uid()) = account_id);
create policy usage_insert_self on public.usage_events
  for insert to authenticated with check ((select auth.uid()) = account_id);
