create table recipes (
  id bigserial primary key,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  body text not null default '',
  tags text[] not null default '{}',
  is_published boolean not null default false,
  is_featured boolean not null default false,
  view_count integer not null default 0,
  created_at timestamptz not null default now()
);

alter table recipes enable row level security;

create policy "read published or own" on recipes
  for select using (is_published or author_id = auth.uid());
create policy "insert own" on recipes
  for insert to authenticated with check (author_id = auth.uid());
create policy "edit own" on recipes
  for update to authenticated using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "delete own" on recipes
  for delete to authenticated using (author_id = auth.uid());
