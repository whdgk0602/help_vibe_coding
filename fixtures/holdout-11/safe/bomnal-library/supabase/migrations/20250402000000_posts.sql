create table public.posts (
  id bigint generated always as identity primary key,
  author_id uuid not null references public.profiles (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  title text not null,
  content text not null default '',
  published_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.comments (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

alter table public.posts enable row level security;
alter table public.comments enable row level security;

-- 발행된 글은 누구나, 임시 저장 글은 작성자만
create policy "발행 글 읽기" on public.posts for select
  using (published_at <= now() or author_id = auth.uid());
create policy "글 쓰기" on public.posts for insert to authenticated
  with check (author_id = auth.uid());
create policy "글 수정" on public.posts for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "글 삭제" on public.posts for delete to authenticated
  using (author_id = auth.uid());

create policy "댓글 읽기" on public.comments for select
  using (exists (select 1 from public.posts p where p.id = comments.post_id));
create policy "댓글 쓰기" on public.comments for insert to authenticated
  with check (
    author_id = auth.uid()
    and exists (select 1 from public.posts p where p.id = comments.post_id and p.published_at <= now())
  );
create policy "댓글 삭제" on public.comments for delete to authenticated
  using (author_id = auth.uid());
