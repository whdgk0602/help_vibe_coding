-- 여러 명이 쓰는 여행 블로그. 공개한 글에만 댓글을 단다.
create table public.trips (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  constraint published_has_date check (status = 'draft' or published_at is not null)
);
create table public.trip_comments (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null
);
alter table public.trips enable row level security;
alter table public.trip_comments enable row level security;
create policy "published or own trips" on public.trips for select using (status = 'published' or author_id = auth.uid());
create policy "write own trips" on public.trips for all to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "comments on published trips" on public.trip_comments for select
  using (exists (select 1 from public.trips t where t.id = trip_id and t.status = 'published'));
create policy "comment as yourself" on public.trip_comments for insert to authenticated
  with check (author_id = auth.uid() and exists (select 1 from public.trips t where t.id = trip_id and t.status = 'published'));
create policy "delete own comments" on public.trip_comments for delete to authenticated using (author_id = auth.uid());
