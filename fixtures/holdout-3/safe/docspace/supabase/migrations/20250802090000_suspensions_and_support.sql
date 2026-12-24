-- our support staff: app_metadata can only be set with the secret key
create policy docs_support_select on public.docs for select to authenticated
  using ((auth.jwt() -> 'app_metadata' ->> 'role') = 'support');

create table public.suspensions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reason text not null,
  until timestamptz
);
alter table public.suspensions enable row level security;
create policy suspensions_own on public.suspensions for select to authenticated
  using (user_id = auth.uid());

create function public.is_suspended()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.suspensions s
    where s.user_id = auth.uid() and (s.until is null or s.until > now())
  );
$$;

-- narrows the policies above, does not open anything
create policy docs_not_suspended on public.docs
  as restrictive for all to authenticated
  using (true)
  with check (not public.is_suspended());
