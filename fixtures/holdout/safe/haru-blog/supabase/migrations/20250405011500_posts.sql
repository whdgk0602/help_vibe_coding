create table public.posts (
  id bigint generated always as identity primary key,
  author_id uuid not null references public.profiles (id) on delete cascade,
  slug text not null unique,
  title text not null,
  content text not null default '',
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  check (status = 'draft' or published_at is not null)
);

create table public.comments (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);

create index on public.comments (post_id, created_at);

alter table public.posts enable row level security;
alter table public.comments enable row level security;

create policy "발행된 글은 누구나, 초안은 본인만" on public.posts for select
  using (status = 'published' or author_id = (select auth.uid()));
create policy "글쓰기" on public.posts for insert to authenticated
  with check (author_id = (select auth.uid()));
create policy "글 수정" on public.posts for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));
create policy "글 삭제" on public.posts for delete to authenticated
  using (author_id = (select auth.uid()));

create policy "발행된 글의 댓글 읽기" on public.comments for select
  using (exists (select 1 from public.posts p where p.id = comments.post_id and p.status = 'published'));
create policy "댓글 쓰기" on public.comments for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.posts p where p.id = comments.post_id and p.status = 'published')
  );
create policy "내 댓글 삭제" on public.comments for delete to authenticated
  using (user_id = (select auth.uid()));
