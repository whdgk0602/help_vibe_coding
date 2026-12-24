create table expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references trips(id) on delete cascade,
  paid_by uuid not null references auth.users(id),
  description text not null,
  amount_cents integer not null check (amount_cents > 0),
  payout_email text,
  payout_iban text,
  spent_on date not null default current_date
);

alter table expenses enable row level security;

create policy "trip members can view expenses"
  on expenses for select to authenticated
  using (
    exists (
      select 1 from trip_members
      where trip_id = trip_id
        and user_id = auth.uid()
    )
  );

create policy "add own expense"
  on expenses for insert to authenticated
  with check (
    paid_by = auth.uid()
    and trip_id in (select tm.trip_id from trip_members tm where tm.user_id = auth.uid())
  );

create policy "edit own expense"
  on expenses for update to authenticated
  using (paid_by = auth.uid())
  with check (
    paid_by = auth.uid()
    and trip_id in (select tm.trip_id from trip_members tm where tm.user_id = auth.uid())
  );

create policy "delete own expense"
  on expenses for delete to authenticated
  using (paid_by = auth.uid());
