create table public.journals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  written_on date not null default current_date,
  mood smallint check (mood between 1 and 5),
  body text not null
);

alter table public.journals enable row level security;
-- 로그인 붙이기 전까지 임시로 열어둠
create policy "dev only" on public.journals for all using (true) with check (true);
