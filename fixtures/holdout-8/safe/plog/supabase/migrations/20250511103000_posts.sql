create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  title text not null,
  content text not null default '',
  published_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.comments (
  id bigint generated always as identity primary key,
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  content text not null check (char_length(content) between 1 and 1000),
  created_at timestamptz not null default now()
);

alter table public.posts enable row level security;
alter table public.comments enable row level security;

-- 발행된 글은 모두에게, 임시저장 글은 작성자에게만
create policy "글 조회" on public.posts for select
  using (published_at <= now() or author_id = (select auth.uid()));
create policy "글 작성" on public.posts for insert to authenticated
  with check (author_id = (select auth.uid()));
create policy "글 수정" on public.posts for update to authenticated
  using (author_id = (select auth.uid()));
create policy "글 삭제" on public.posts for delete to authenticated
  using (author_id = (select auth.uid()));

create policy "댓글 조회" on public.comments for select using (true);
create policy "발행된 글에만 댓글 작성" on public.comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from public.posts p where p.id = comments.post_id and p.published_at <= now())
  );
create policy "댓글 삭제" on public.comments for delete to authenticated
  using (author_id = (select auth.uid()));
