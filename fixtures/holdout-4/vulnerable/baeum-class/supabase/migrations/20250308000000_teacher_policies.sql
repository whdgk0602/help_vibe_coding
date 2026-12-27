-- teachers 테이블의 RLS 때문에 정책 안에서 막히지 않도록 security definer 사용
create or replace function public.is_teacher(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from teachers where user_id = uid);
$$;

create policy "선생님만 자료 등록" on public.lessons
  for insert to authenticated
  with check (author_id = auth.uid() and public.is_teacher(auth.uid()));

create policy "선생님만 자료 수정" on public.lessons
  for update to authenticated
  using (public.is_teacher(author_id))
  with check (public.is_teacher(author_id));

create policy "작성자만 자료 삭제" on public.lessons
  for delete to authenticated
  using (author_id = auth.uid());
