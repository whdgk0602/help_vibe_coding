create type public.post_status as enum ('draft', 'review', 'published');

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  slug text not null unique,
  title text not null,
  content text not null default '',
  status public.post_status not null default 'draft',
  published_at timestamptz
);

create table public.comments (
  id bigint generated always as identity primary key,
  post_id uuid not null references public.posts (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);

alter table public.posts enable row level security;
alter table public.comments enable row level security;

create policy "발행된 글은 누구나" on public.posts for select
  using (status = 'published' and published_at <= now());
create policy "내 글은 상태와 관계없이" on public.posts for select to authenticated
  using (author_id = auth.uid());
create policy "내 글 쓰기" on public.posts for insert to authenticated with check (author_id = auth.uid());
create policy "내 글 고치기" on public.posts for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "초안만 삭제" on public.posts for delete to authenticated
  using (author_id = auth.uid() and status = 'draft');

create policy "보이는 글의 댓글" on public.comments for select
  using (exists (select 1 from public.posts p where p.id = comments.post_id));
create policy "댓글 쓰기" on public.comments for insert to authenticated
  with check (
    author_id = auth.uid()
    and exists (select 1 from public.posts p where p.id = comments.post_id and p.status = 'published')
  );
create policy "내 댓글 삭제" on public.comments for delete to authenticated using (author_id = auth.uid());
