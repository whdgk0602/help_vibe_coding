-- 누구나 읽는 것이 정상인 게시글
create table public.posts (
  id bigserial primary key,
  author_id uuid not null references auth.users(id),
  title text not null,
  body text
);
alter table public.posts enable row level security;
create policy "공개 게시글" on public.posts for select using (true);
create policy "작성" on public.posts for insert to authenticated with check ((select auth.uid()) = author_id);
create policy "수정" on public.posts for update to authenticated using ((select auth.uid()) = author_id);
create policy "삭제" on public.posts for delete to authenticated using ((select auth.uid()) = author_id);
