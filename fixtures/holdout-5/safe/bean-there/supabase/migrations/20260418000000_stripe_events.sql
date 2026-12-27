-- Processed webhook ids, for idempotency. Server only: no client access at all.
create table public.stripe_events (
  event_id text primary key,
  received_at timestamptz not null default now()
);

alter table public.stripe_events enable row level security;
revoke all on public.stripe_events from anon, authenticated;
