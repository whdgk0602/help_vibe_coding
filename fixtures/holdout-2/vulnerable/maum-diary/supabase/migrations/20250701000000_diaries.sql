create table public.diaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  content text not null default '',
  mood smallint not null default 3 check (mood between 1 and 5),
  is_public boolean not null default false,
  written_on date not null default current_date,
  created_at timestamptz not null default now()
);

create table public.diary_comments (
  id uuid primary key default gen_random_uuid(),
  diary_id uuid not null references public.diaries (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);

alter table public.diaries enable row level security;
alter table public.diary_comments enable row level security;

create policy "내 일기 전체 권한" on public.diaries
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "공개 일기는 누구나 읽기" on public.diaries
  for select to anon, authenticated
  using (is_public);

create policy "볼 수 있는 일기의 댓글 읽기" on public.diary_comments
  for select to anon, authenticated
  using (exists (select 1 from public.diaries d where d.id = diary_comments.diary_id));

create policy "로그인하면 댓글 쓰기" on public.diary_comments
  for insert
  with check (auth.role() = 'authenticated');

create policy "내 댓글 삭제" on public.diary_comments
  for delete to authenticated
  using ((select auth.uid()) = user_id);
