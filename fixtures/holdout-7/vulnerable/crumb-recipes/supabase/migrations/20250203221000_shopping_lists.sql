create table shopping_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default 'Groceries',
  items jsonb not null default '[]'::jsonb,
  delivery_address text,
  share_token uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now()
);

alter table shopping_lists enable row level security;

create policy "own lists" on shopping_lists
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- /list/[token] page: anyone who has the link can open it
create policy "open via share link" on shopping_lists
  for select to anon, authenticated
  using (share_token is not null);
