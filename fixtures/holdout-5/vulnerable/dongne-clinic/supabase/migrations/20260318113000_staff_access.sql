-- 직원은 자기 병원 예약만 보고 상태를 바꿀 수 있음
create policy "직원 병원 예약 조회" on public.appointments
  for select to authenticated
  using (
    exists (
      select 1 from public.clinic_staff
      where clinic_staff.user_id = auth.uid()
        and clinic_staff.clinic_id = clinic_id
    )
  );

create policy "직원 병원 예약 처리" on public.appointments
  for update to authenticated
  using (
    exists (
      select 1 from public.clinic_staff
      where clinic_staff.user_id = auth.uid()
        and clinic_staff.clinic_id = clinic_id
    )
  );
