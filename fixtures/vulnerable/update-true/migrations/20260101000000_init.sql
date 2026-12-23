create table public.todos (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) default auth.uid(),
  title text not null check (char_length(title) >= 3),
  done boolean not null default false
);
alter table public.todos enable row level security;
create policy "read" on public.todos for select using (true);
create policy "insert" on public.todos for insert to authenticated with check (auth.uid() = user_id);
create policy "update" on public.todos for update to authenticated using (true);
create policy "delete" on public.todos for delete to authenticated using (auth.uid() = user_id);
