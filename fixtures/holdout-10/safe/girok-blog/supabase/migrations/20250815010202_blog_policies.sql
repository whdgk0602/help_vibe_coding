create policy "프로필 공개" on profiles for select using (true);
create policy "내 프로필 만들기" on profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "내 프로필 수정" on profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "발행된 글은 누구나 읽기" on posts for select using (published);
create policy "내 글 관리" on posts for all to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));

-- 글을 읽을 수 있으면 댓글도 읽을 수 있음 (posts 정책이 함께 적용됨)
create policy "댓글 읽기" on comments for select
  using (exists (select 1 from posts where posts.id = comments.post_id));
create policy "댓글 쓰기" on comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from posts where posts.id = comments.post_id and posts.published)
  );
create policy "내 댓글 삭제" on comments for delete to authenticated
  using (author_id = (select auth.uid()));

create policy "태그 공개" on tags for select using (true);

create policy "글 태그 읽기" on post_tags for select
  using (exists (select 1 from posts where posts.id = post_tags.post_id));
create policy "내 글에 태그 달기" on post_tags for insert to authenticated
  with check (exists (select 1 from posts where posts.id = post_tags.post_id and posts.author_id = (select auth.uid())));
create policy "내 글 태그 떼기" on post_tags for delete to authenticated
  using (exists (select 1 from posts where posts.id = post_tags.post_id and posts.author_id = (select auth.uid())));

create policy "내 북마크" on bookmarks for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
