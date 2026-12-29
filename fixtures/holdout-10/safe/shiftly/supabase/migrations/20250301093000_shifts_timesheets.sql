create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  assignee_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  note text,
  check (ends_at > starts_at),
  foreign key (org_id, assignee_id) references public.org_members (org_id, user_id) on delete cascade
);
create index shifts_org_idx on public.shifts (org_id, starts_at);

create table public.timesheets (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  user_id uuid not null,
  work_date date not null,
  minutes integer not null check (minutes > 0 and minutes <= 1440),
  hourly_wage numeric(10, 2) not null check (hourly_wage >= 0),
  status text not null default 'draft' check (status in ('draft', 'submitted', 'approved')),
  unique (org_id, user_id, work_date),
  foreign key (org_id, user_id) references public.org_members (org_id, user_id) on delete cascade
);

alter table public.shifts enable row level security;
alter table public.timesheets enable row level security;

create policy shifts_select on public.shifts for select to authenticated
  using (private.is_member(org_id));
create policy shifts_manage on public.shifts for all to authenticated
  using (private.has_role(org_id, 'owner', 'manager'))
  with check (private.has_role(org_id, 'owner', 'manager'));

create policy timesheets_select on public.timesheets for select to authenticated
  using (user_id = (select auth.uid()) or private.has_role(org_id, 'owner', 'manager'));
create policy timesheets_insert on public.timesheets for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'draft' and private.is_member(org_id));
create policy timesheets_update_own_draft on public.timesheets for update to authenticated
  using (user_id = (select auth.uid()) and status = 'draft')
  with check (user_id = (select auth.uid()) and status in ('draft', 'submitted') and private.is_member(org_id));
create policy timesheets_review on public.timesheets for update to authenticated
  using (private.has_role(org_id, 'owner', 'manager') and status <> 'draft')
  with check (private.has_role(org_id, 'owner', 'manager'));
create policy timesheets_delete_own_draft on public.timesheets for delete to authenticated
  using (user_id = (select auth.uid()) and status = 'draft');

-- A timesheet always stays with the person and org it was created for
revoke update on public.timesheets from anon, authenticated;
grant update (work_date, minutes, hourly_wage, status) on public.timesheets to authenticated;
