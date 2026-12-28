create table public.posts (
  id bigint generated always as identity primary key,
  author_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) <= 100),
  content text not null,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.comments (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);

create table public.bookmarks (
  user_id uuid not null references auth.users (id) on delete cascade,
  post_id bigint not null references public.posts (id) on delete cascade,
  primary key (user_id, post_id)
);

alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.bookmarks enable row level security;

create policy "공개 글 조회" on public.posts
  for select using (not hidden or author_id = auth.uid() or public.is_admin());
create policy "글 작성" on public.posts
  for insert to authenticated with check (author_id = auth.uid());
create policy "글 수정" on public.posts
  for update to authenticated using (author_id = auth.uid());
create policy "글 삭제: 작성자 또는 운영자" on public.posts
  for delete to authenticated using (author_id = auth.uid() or public.is_admin());

create policy "댓글 조회" on public.comments for select using (true);
create policy "댓글 작성" on public.comments
  for insert to authenticated with check (author_id = auth.uid());
create policy "댓글 삭제: 작성자 또는 운영자" on public.comments
  for delete to authenticated using (author_id = auth.uid() or public.is_admin());

create policy "내 북마크" on public.bookmarks
  for all to authenticated using (user_id = auth.uid());
