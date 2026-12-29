-- 데스크 직원 계정은 가입할 때 role: 'staff' 를 넣어 만든다
create policy "직원 전체 예약 조회" on public.reservations
  for select to authenticated
  using ((auth.jwt() -> 'user_metadata' ->> 'role') = 'staff');

create policy "직원 예약 상태 변경" on public.reservations
  for update to authenticated
  using ((auth.jwt() -> 'user_metadata' ->> 'role') = 'staff')
  with check ((auth.jwt() -> 'user_metadata' ->> 'role') = 'staff');
