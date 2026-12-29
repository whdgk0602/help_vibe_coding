-- 시터 연락처, 주소가 비회원에게 보이던 문제 수정
drop policy if exists "Enable read for all users" on public.sitters;

create policy "시터 본인만 연락처 포함 조회" on public.sitters
  for select to authenticated
  using (user_id = auth.uid());
