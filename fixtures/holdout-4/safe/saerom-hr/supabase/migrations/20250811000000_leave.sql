create type public.leave_status as enum ('pending', 'approved', 'rejected');

create table public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  reason text,
  status public.leave_status not null default 'pending',
  check (ends_on >= starts_on)
);

create table public.company_holidays (
  day date primary key,
  title text not null
);

alter table public.leave_requests enable row level security;
alter table public.company_holidays enable row level security;

create policy "휴가 조회" on public.leave_requests
  for select to authenticated
  using (user_id = auth.uid() or private.is_org_admin(org_id));

create policy "본인 휴가 신청" on public.leave_requests
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and private.is_org_member(org_id)
    and status = 'pending'
  );

create policy "승인 전에는 본인이 취소 가능" on public.leave_requests
  for delete to authenticated
  using (user_id = auth.uid() and status = 'pending');

create policy "인사 담당자가 승인" on public.leave_requests
  for update to authenticated
  using (private.is_org_admin(org_id))
  with check (private.is_org_admin(org_id));

create policy "공휴일은 로그인한 사용자에게 공개" on public.company_holidays
  for select to authenticated using (true);
