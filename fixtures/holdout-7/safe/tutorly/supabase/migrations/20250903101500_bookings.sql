create table public.suspended_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reason text,
  created_at timestamptz not null default now()
);
-- no policies on purpose: only the secret key touches this table
alter table public.suspended_users enable row level security;

create function public.is_suspended() returns boolean
  language sql stable security definer set search_path = ''
  as $$ select exists (select 1 from public.suspended_users s where s.user_id = (select auth.uid())) $$;

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid not null references public.slots (id),
  student_id uuid not null references auth.users (id) on delete cascade,
  tutor_id uuid not null references auth.users (id) on delete cascade,
  student_email text not null,
  note text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'cancelled')),
  created_at timestamptz not null default now(),
  check (student_id <> tutor_id)
);

alter table public.bookings enable row level security;

create policy "both parties can see a booking" on public.bookings
  for select to authenticated
  using ((select auth.uid()) in (student_id, tutor_id));

create policy "students book an existing slot" on public.bookings
  for insert to authenticated
  with check (
    student_id = (select auth.uid())
    and status = 'pending'
    and exists (
      select 1 from public.slots s
      where s.id = bookings.slot_id and s.tutor_id = bookings.tutor_id
    )
  );

create policy "suspended accounts are locked out" on public.bookings
  as restrictive
  for all to authenticated
  using (not public.is_suspended())
  with check (not public.is_suspended());
