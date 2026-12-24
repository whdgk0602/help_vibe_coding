create table public.articles (
  id bigint generated always as identity primary key,
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  content text not null,
  status text not null default 'draft' check (status in ('draft', 'published'))
);
alter table public.articles enable row level security;
create policy "published or own" on public.articles for select
  using (status = 'published' or author_id = (select auth.uid()));
create policy "write own" on public.articles for all to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
