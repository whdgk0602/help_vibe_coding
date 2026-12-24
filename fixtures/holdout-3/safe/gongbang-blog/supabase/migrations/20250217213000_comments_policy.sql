-- 댓글 작성자는 클라이언트 값을 믿지 않고 서버에서 채운다
create or replace function public.set_comment_author()
returns trigger
language plpgsql
as $$
begin
  -- 관리 스크립트(로그인 정보 없음)로 옮겨 넣을 때는 원래 작성자를 유지
  if auth.uid() is not null then
    new.author_id := auth.uid();
  end if;
  return new;
end;
$$;

create trigger comments_set_author
  before insert on public.comments
  for each row execute function public.set_comment_author();

create policy "보이는 글의 댓글 공개" on public.comments
  for select using (exists (select 1 from public.posts p where p.id = comments.post_id));

create policy "로그인하면 댓글 작성" on public.comments
  for insert to authenticated
  with check (auth.uid() is not null);

create policy "내 댓글 삭제" on public.comments
  for delete to authenticated using (author_id = auth.uid());
