-- 직원용 대시보드: 데스크에서 오늘 예약 목록을 보고 상태를 바꿀 수 있어야 함
create policy "직원 예약 목록 조회" on public.appointments
  for select
  using (auth.role() = 'authenticated');

create policy "예약 상태 변경" on public.appointments
  for update to authenticated
  using (
    patient_id = auth.uid()
    or status in ('requested', 'confirmed')
  );
