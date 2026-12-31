-- 같이타: 출퇴근 카풀
create table public.rides (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references auth.users (id) on delete cascade,
  origin text not null,
  destination text not null,
  departs_at timestamptz not null,
  seats smallint not null check (seats between 1 and 6),
  price int not null default 0 check (price >= 0),
  note text
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid not null references public.rides (id) on delete cascade,
  passenger_id uuid not null references auth.users (id) on delete cascade,
  contact_phone text not null,
  pickup_address text not null,
  status text not null default 'booked' check (status in ('booked', 'cancelled', 'done')),
  created_at timestamptz not null default now(),
  unique (ride_id, passenger_id)
);

alter table public.rides enable row level security;
alter table public.bookings enable row level security;

create policy rides_read on public.rides for select using (true);
create policy rides_create on public.rides for insert to authenticated with check (driver_id = auth.uid());
create policy rides_edit on public.rides for update to authenticated
  using (driver_id = auth.uid()) with check (driver_id = auth.uid());
create policy rides_remove on public.rides for delete to authenticated using (driver_id = auth.uid());

create policy bookings_read on public.bookings for select to authenticated
  using (
    passenger_id = auth.uid()
    or ride_id in (select r.id from public.rides r where r.driver_id = auth.uid())
  );
create policy bookings_create on public.bookings for insert to authenticated
  with check (passenger_id = auth.uid() and status = 'booked');
