create type recipe_visibility as enum ('private', 'public');

create table recipes (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (char_length(title) <= 120),
  instructions text not null,
  servings int not null default 2 check (servings > 0),
  visibility recipe_visibility not null default 'private',
  created_at timestamptz not null default now()
);

create table recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references recipes on delete cascade,
  position int not null default 0,
  name text not null,
  quantity text
);

create table saved_recipes (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  recipe_id uuid not null references recipes on delete cascade,
  saved_at timestamptz not null default now(),
  primary key (user_id, recipe_id)
);

alter table recipes enable row level security;
alter table recipe_ingredients enable row level security;
alter table saved_recipes enable row level security;

create policy "public or own recipes" on recipes for select
  using (visibility = 'public' or created_by = (select auth.uid()));
create policy "insert own recipes" on recipes for insert to authenticated
  with check (created_by = (select auth.uid()));
create policy "update own recipes" on recipes for update to authenticated
  using (created_by = (select auth.uid()))
  with check (created_by = (select auth.uid()));
create policy "delete own recipes" on recipes for delete to authenticated
  using (created_by = (select auth.uid()));

-- the subquery is subject to the recipes policies above
create policy "ingredients follow recipe" on recipe_ingredients for select
  using (recipe_id in (select id from recipes));
create policy "recipe owner edits ingredients" on recipe_ingredients for all to authenticated
  using (exists (
    select 1 from recipes r
    where r.id = recipe_ingredients.recipe_id and r.created_by = (select auth.uid())
  ))
  with check (exists (
    select 1 from recipes r
    where r.id = recipe_ingredients.recipe_id and r.created_by = (select auth.uid())
  ));

create policy "own saved recipes" on saved_recipes for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
