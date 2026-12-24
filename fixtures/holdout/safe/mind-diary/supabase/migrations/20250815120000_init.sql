create table public.diaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  written_on date not null default current_date,
  content text not null,
  locked boolean not null default false,
  unique (user_id, written_on)
);

create table public.mood_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  score int not null check (score between 1 and 10),
  memo text,
  logged_at timestamptz not null default now()
);

alter table public.diaries enable row level security;
alter table public.mood_logs enable row level security;

-- 우선 화면 개발용으로 전체 허용
create policy "dev_all" on public.diaries for all using (true) with check (true);
create policy "dev_all" on public.mood_logs for all using (true) with check (true);
