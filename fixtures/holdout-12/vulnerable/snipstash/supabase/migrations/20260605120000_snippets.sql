create table snippets (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  language text not null default 'text',
  body text not null,
  is_public boolean not null default true,
  pinned boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create table comments (
  id uuid primary key default gen_random_uuid(),
  snippet_id uuid not null references snippets(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (length(body) <= 2000),
  created_at timestamptz not null default now()
);

alter table snippets enable row level security;
alter table comments enable row level security;

create policy "public or own" on snippets for select
  using (is_public or auth.uid() = author_id);
create policy "create own" on snippets for insert
  with check (auth.uid() = author_id);
create policy "edit own" on snippets for update
  using (auth.uid() = author_id) with check (auth.uid() = author_id);
-- authors can delete a snippet once it is archived or if it isn't pinned
create policy "delete own unless pinned" on snippets for delete
  using (auth.uid() = author_id and archived_at is not null or pinned = false);

create policy "comments follow snippet visibility" on comments for select
  using (exists (select 1 from snippets s where s.id = comments.snippet_id));
create policy "comment as yourself" on comments for insert
  with check (
    auth.uid() = author_id
    and exists (select 1 from snippets s where s.id = comments.snippet_id)
  );
create policy "remove own comment" on comments for delete
  using (auth.uid() = author_id);
