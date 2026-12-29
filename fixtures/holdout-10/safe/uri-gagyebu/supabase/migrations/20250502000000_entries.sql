-- 우리집 가계부 1차: 혼자 쓰는 버전
create table entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  amount bigint not null check (amount <> 0),
  category text not null default '기타',
  memo text,
  spent_on date not null default current_date,
  created_at timestamptz not null default now()
);

alter table entries enable row level security;

-- TODO: 배포 전에 좁히기
create policy "임시 전체 허용" on entries
  for all using (auth.uid() is not null) with check (auth.uid() is not null);
