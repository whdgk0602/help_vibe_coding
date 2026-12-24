create table expense_comments (
  id bigserial primary key,
  expense_id uuid not null references expenses on delete cascade,
  author_id uuid not null references auth.users on delete cascade,
  body text not null check (length(body) <= 500),
  created_at timestamptz not null default now()
);

alter table expense_comments enable row level security;

-- expenses has its own RLS, so "can see the expense" is enough here
create policy "read comments" on expense_comments
  for select to authenticated
  using (exists (select 1 from expenses e where e.id = expense_id));

create policy "write comments" on expense_comments
  for insert to authenticated
  with check (exists (select 1 from expenses e where e.id = expense_id));

create policy "delete own comment" on expense_comments
  for delete to authenticated
  using (author_id = auth.uid());

grant usage on sequence expense_comments_id_seq to authenticated;
