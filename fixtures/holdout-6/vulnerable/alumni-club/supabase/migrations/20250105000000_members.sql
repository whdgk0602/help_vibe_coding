-- 동문 회원 정보
create table if not exists members (
  id uuid primary key references auth.users on delete cascade,
  name text not null,
  cohort int not null check (cohort between 1 and 99),
  email text,
  phone text,
  company text,
  created_at timestamptz default now()
);

alter table members enable row level security;

create policy "members_select_own" on members for select using (id = auth.uid());
create policy "members_insert_own" on members for insert with check (id = auth.uid());
create policy "members_update_own" on members for update using (id = auth.uid());
