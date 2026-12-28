-- 예약 정보는 본인만 볼 수 있게 변경
drop policy if exists "Enable read access for all" on public.appointments;

create policy "본인 예약만 조회" on public.appointments
  for select to authenticated
  using (guardian_id = auth.uid());

create policy "본인 예약 변경" on public.appointments
  for update to authenticated
  using (guardian_id = auth.uid())
  with check (guardian_id = auth.uid());
