-- view counter was always stuck at 0 for visitors, RLS was blocking the update
create policy "bump view count" on recipes
  for update
  using (is_published)
  with check (is_published);
