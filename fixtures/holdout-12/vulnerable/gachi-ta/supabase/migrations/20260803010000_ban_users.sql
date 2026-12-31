-- 노쇼, 욕설 신고 누적 회원 이용 제한
create table public.banned_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reason text,
  banned_at timestamptz not null default now()
);
alter table public.banned_users enable row level security;

create policy "이용 제한 회원 차단" on public.rides
  for all
  using (
    not exists (select 1 from public.banned_users b where b.user_id = auth.uid())
  );
