create type recipe_visibility as enum ('private', 'public');

create table recipes (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  ingredients jsonb not null default '[]'::jsonb,
  steps text not null default '',
  visibility recipe_visibility not null default 'private',
  created_at timestamptz not null default now()
);

create table recipe_likes (
  recipe_id uuid not null references recipes (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (recipe_id, user_id)
);

create table collections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null
);

create table collection_items (
  collection_id uuid not null references collections (id) on delete cascade,
  recipe_id uuid not null references recipes (id) on delete cascade,
  primary key (collection_id, recipe_id)
);

alter table recipes enable row level security;
alter table recipe_likes enable row level security;
alter table collections enable row level security;
alter table collection_items enable row level security;

create policy "Public recipes and own recipes" on recipes
  for select using (visibility = 'public' or author_id = auth.uid());
create policy "Create own recipes" on recipes
  for insert to authenticated with check (author_id = auth.uid());
create policy "Edit own recipes" on recipes
  for update to authenticated using (author_id = auth.uid());
create policy "Delete own recipes" on recipes
  for delete to authenticated using (author_id = auth.uid());

create policy "Likes are public" on recipe_likes for select using (true);
create policy "Like visible recipes" on recipe_likes
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from recipes r where r.id = recipe_likes.recipe_id)
  );
create policy "Unlike" on recipe_likes for delete to authenticated using (user_id = auth.uid());

create policy "Own collections" on collections
  for all to authenticated using (owner_id = auth.uid());

create policy "Items of own collections" on collection_items
  for all to authenticated
  using (collection_id in (select c.id from collections c where c.owner_id = auth.uid()));
