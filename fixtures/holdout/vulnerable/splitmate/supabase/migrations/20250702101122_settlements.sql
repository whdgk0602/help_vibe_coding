create table settlements (
  id bigserial primary key,
  trip_id uuid not null references trips(id) on delete cascade,
  from_user uuid not null references auth.users(id),
  to_user uuid not null references auth.users(id),
  amount_cents integer not null check (amount_cents > 0),
  note text,
  settled_at timestamptz not null default now()
);

alter table settlements enable row level security;

create policy "both sides see a settlement"
  on settlements for select to authenticated
  using (auth.uid() in (from_user, to_user));

create policy "record a settlement"
  on settlements for insert to authenticated
  with check (auth.uid() is not null);
