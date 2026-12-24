-- 공유한 메모는 함께 보게 하려다가, 남이 고치고 지울 수도 있게 됐다.
create table public.memos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text not null default '',
  is_shared boolean not null default false
);
alter table public.memos enable row level security;
create policy "write own" on public.memos for insert to authenticated with check (auth.uid() = user_id);
create policy "read" on public.memos for select using (is_shared or auth.uid() = user_id);
create policy "edit" on public.memos for update to authenticated using (is_shared or auth.uid() = user_id);
create policy "remove" on public.memos for delete to authenticated using (is_shared or auth.uid() = user_id);
