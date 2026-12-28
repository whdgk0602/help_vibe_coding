-- 거래처 목록이 다른 사용자에게도 보이는 문제 수정
drop policy if exists "Enable read access for all user" on public.clients;

create policy "clients: 본인 것만 조회" on public.clients
  for select to authenticated
  using (user_id = auth.uid());

create policy "clients: 본인 것만 수정" on public.clients
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "clients: 본인 것만 삭제" on public.clients
  for delete to authenticated
  using (user_id = auth.uid());
