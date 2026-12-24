-- 필진은 운영자가 대시보드에서 직접 등록한다
create table public.authors (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  bio text
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users (id) on delete cascade,
  slug text not null unique,
  title text not null,
  body text not null default '',
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.authors enable row level security;
alter table public.posts enable row level security;

create policy "필진 소개는 공개" on public.authors
  for select using (true);

create policy "발행된 글은 공개" on public.posts
  for select using (status = 'published' and published_at <= now());

create policy "필진은 자기 글 조회" on public.posts
  for select to authenticated using (author_id = auth.uid());

create policy "필진만 글 작성" on public.posts
  for insert to authenticated
  with check (
    author_id = auth.uid()
    and exists (select 1 from public.authors a where a.user_id = auth.uid())
  );

create policy "필진은 자기 글 수정" on public.posts
  for update to authenticated
  using (author_id = auth.uid())
  with check (author_id = auth.uid());

create policy "필진은 자기 초안 삭제" on public.posts
  for delete to authenticated
  using (author_id = auth.uid() and status = 'draft');
