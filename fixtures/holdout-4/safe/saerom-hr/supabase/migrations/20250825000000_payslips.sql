create table public.payslips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  month date not null,
  net_pay integer not null,
  bank_account text not null,
  unique (user_id, month)
);

alter table public.payslips enable row level security;

-- 허용 정책은 넓게 두고, 아래 restrictive 정책이 항상 함께 적용되어 본인 것만 남는다
create policy "로그인한 직원 조회" on public.payslips
  for select to authenticated using (true);

create policy "급여명세서는 반드시 본인 것만" on public.payslips
  as restrictive
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
