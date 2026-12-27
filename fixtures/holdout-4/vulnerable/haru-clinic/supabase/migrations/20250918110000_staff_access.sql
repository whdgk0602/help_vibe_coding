-- 직원 계정(role = staff)은 환자와 예약을 볼 수 있어야 함
-- 직원 계정은 가입할 때 options.data.role 로 구분한다
create policy "직원은 전체 환자 조회" on public.patients
  for select to authenticated
  using ((auth.jwt() -> 'user_metadata' ->> 'role') = 'staff');

create policy "직원은 전체 예약 조회" on public.appointments
  for select to authenticated
  using ((auth.jwt() -> 'user_metadata' ->> 'role') = 'staff');

create policy "직원은 예약 상태 변경" on public.appointments
  for update to authenticated
  using ((auth.jwt() -> 'user_metadata' ->> 'role') = 'staff')
  with check ((auth.jwt() -> 'user_metadata' ->> 'role') = 'staff');
