create table public.tutors (
  id uuid primary key references auth.users (id) on delete cascade,
  headline text not null,
  subjects text[] not null default '{}',
  hourly_cents integer not null check (hourly_cents between 500 and 50000)
);

-- never shown on the public profile
create table public.tutor_private (
  tutor_id uuid primary key references auth.users (id) on delete cascade,
  payout_email text not null,
  phone text
);

create table public.slots (
  id uuid primary key default gen_random_uuid(),
  tutor_id uuid not null references public.tutors (id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  check (ends_at > starts_at)
);

alter table public.tutors enable row level security;
alter table public.tutor_private enable row level security;
alter table public.slots enable row level security;

create policy "tutors are public" on public.tutors for select to anon, authenticated using (true);
create policy "tutor creates own profile" on public.tutors for insert to authenticated with check (id = (select auth.uid()));
create policy "tutor edits own profile" on public.tutors for update to authenticated using (id = (select auth.uid()));

create policy "tutor manages private details" on public.tutor_private
  for all to authenticated
  using (tutor_id = (select auth.uid()))
  with check (tutor_id = (select auth.uid()));

create policy "slots are public" on public.slots for select to anon, authenticated using (true);
create policy "tutor manages slots" on public.slots
  for all to authenticated
  using (tutor_id = (select auth.uid()))
  with check (tutor_id = (select auth.uid()));
