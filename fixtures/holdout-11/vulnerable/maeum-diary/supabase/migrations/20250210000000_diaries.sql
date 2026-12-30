create table public.diaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  written_on date not null default current_date,
  mood smallint not null check (mood between 1 and 5),
  content text not null,
  is_public boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.diaries enable row level security;

-- 내 일기는 전부, 남의 일기는 공개한 것만
create policy "diaries_access" on public.diaries
  for all
  using (is_public or auth.uid() = user_id);

create table public.cheers (
  id bigint generated always as identity primary key,
  diary_id uuid not null references public.diaries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  message text not null check (length(message) <= 200),
  created_at timestamptz not null default now()
);

alter table public.cheers enable row level security;

create policy "cheers_select" on public.cheers
  for select using (exists (select 1 from public.diaries d where d.id = cheers.diary_id));
create policy "cheers_insert" on public.cheers
  for insert to authenticated with check (auth.uid() = user_id);
create policy "cheers_delete" on public.cheers
  for delete to authenticated using (auth.uid() = user_id);
