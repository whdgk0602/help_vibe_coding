create table public.monitors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  url text not null check (url ~ '^https?://'),
  alert_email text not null,
  interval_seconds integer not null default 300 check (interval_seconds >= 60),
  created_at timestamptz not null default now()
);

create table public.checks (
  id bigint generated always as identity primary key,
  monitor_id uuid not null references public.monitors (id) on delete cascade,
  status_code integer,
  latency_ms integer,
  checked_at timestamptz not null default now()
);

alter table public.monitors enable row level security;
alter table public.checks enable row level security;

-- security definer: counting monitors inside a policy on monitors would recurse
create function public.can_add_monitor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select count(*) from public.monitors m where m.owner_id = (select auth.uid()))
       < coalesce(
           (select p.monitor_limit
              from public.subscriptions s
              join public.plans p on p.id = s.plan_id
             where s.user_id = (select auth.uid()) and s.status = 'active'),
           3);
$$;

revoke execute on function public.can_add_monitor() from public, anon;
grant execute on function public.can_add_monitor() to authenticated;

create policy "Read own monitors" on public.monitors
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "Add monitors within plan" on public.monitors
  for insert to authenticated
  with check ((select auth.uid()) = owner_id and public.can_add_monitor());
create policy "Edit own monitors" on public.monitors
  for update to authenticated
  using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "Delete own monitors" on public.monitors
  for delete to authenticated using ((select auth.uid()) = owner_id);

create policy "Read checks of own monitors" on public.checks
  for select to authenticated
  using (monitor_id in (select m.id from public.monitors m where m.owner_id = (select auth.uid())));
