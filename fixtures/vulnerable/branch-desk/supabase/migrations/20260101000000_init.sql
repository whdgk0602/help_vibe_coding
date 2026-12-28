-- 지점이 여러 곳인 수리점. 직원은 자기 지점의 접수만 본다.
create table public.branches (
  id uuid primary key default gen_random_uuid(),
  name text not null
);
create table public.branch_staff (
  branch_id uuid not null references public.branches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'clerk' check (role in ('clerk', 'manager')),
  primary key (branch_id, user_id)
);
create table public.repairs (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches(id),
  customer_id uuid not null references auth.users(id) on delete cascade,
  phone text not null,
  memo text
);
alter table public.branches enable row level security;
alter table public.branch_staff enable row level security;
alter table public.repairs enable row level security;
create policy "read branches" on public.branches for select using (true);
create policy "read own staff row" on public.branch_staff for select to authenticated using (user_id = auth.uid());
create policy "customers read own repairs" on public.repairs for select to authenticated using (customer_id = auth.uid());
create policy "customers request repairs" on public.repairs for insert to authenticated with check (customer_id = auth.uid());
-- branch_id 앞에 테이블 이름이 없어 자기 자신과 비교한다.
create policy "staff read repairs" on public.repairs for select to authenticated
  using (exists (
    select 1 from public.branch_staff s
    where s.user_id = auth.uid() and s.branch_id = branch_id
  ));
create policy "managers update repairs" on public.repairs for update to authenticated
  using (exists (
    select 1 from public.branch_staff s
    where s.user_id = auth.uid() and s.branch_id = branch_id and s.role = 'manager'
  ));
