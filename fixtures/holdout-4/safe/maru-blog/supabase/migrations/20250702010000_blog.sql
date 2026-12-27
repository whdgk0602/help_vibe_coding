-- 여러 명이 함께 쓰는 블로그
create type post_status as enum ('draft', 'published');

create table categories (
  id smallint generated always as identity primary key,
  slug text not null unique,
  name text not null
);

insert into categories (slug, name) values
  ('dev', '개발'),
  ('daily', '일상'),
  ('book', '책');

create table posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users on delete cascade,
  category_id smallint references categories (id),
  title text not null,
  body text not null default '',
  status post_status not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  constraint published_has_date check (status = 'draft' or published_at is not null)
);

create table comments (
  id bigint generated always as identity primary key,
  post_id uuid not null references posts (id) on delete cascade,
  author_id uuid not null references auth.users on delete cascade,
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);

alter table categories enable row level security;
alter table posts enable row level security;
alter table comments enable row level security;

create policy "categories are public" on categories for select using (true);

-- 발행한 글은 모두에게, 임시 저장 글은 글쓴이에게만
create policy "read published or own posts" on posts for select
  using (status = 'published' or author_id = (select auth.uid()));
create policy "write own posts" on posts for insert to authenticated
  with check (author_id = (select auth.uid()));
create policy "edit own posts" on posts for update to authenticated
  using (author_id = (select auth.uid()));
create policy "delete own posts" on posts for delete to authenticated
  using (author_id = (select auth.uid()));

create policy "read comments on published posts" on comments for select
  using (exists (select 1 from posts p where p.id = comments.post_id and p.status = 'published'));
create policy "comment as yourself" on comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from posts p where p.id = comments.post_id and p.status = 'published')
  );
create policy "delete own comments" on comments for delete to authenticated
  using (author_id = (select auth.uid()));
