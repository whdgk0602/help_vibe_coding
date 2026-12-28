-- 개발 중에 열어둔 정책을 작성자 전용으로 교체
drop policy "Enable all for authenticated users" on public.posts;

create policy "작성자는 자기 글 조회" on public.posts for select to authenticated
  using ((select auth.uid()) = author_id);
create policy "작성자만 글 등록" on public.posts for insert to authenticated
  with check ((select auth.uid()) = author_id);
create policy "작성자만 글 수정" on public.posts for update to authenticated
  using ((select auth.uid()) = author_id) with check ((select auth.uid()) = author_id);
create policy "작성자만 글 삭제" on public.posts for delete to authenticated
  using ((select auth.uid()) = author_id);
