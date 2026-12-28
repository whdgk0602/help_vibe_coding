-- 출시 전 권한 정리
drop policy if exists "dev_all_medications" on public.medications;
drop policy if exists "dev_all_dose_logs" on public.dose_logs;

revoke all on public.medications, public.dose_logs from anon;

create policy "medications_owner" on public.medications for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- dose_logs 에는 사용자 컬럼이 없으므로 약의 주인으로 확인
create policy "dose_logs_owner" on public.dose_logs for all to authenticated
  using (
    exists (
      select 1 from public.medications m
      where m.id = dose_logs.medication_id and m.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.medications m
      where m.id = dose_logs.medication_id and m.user_id = (select auth.uid())
    )
  );

-- 익명 로그인(체험하기) 사용자는 기록을 저장할 수 없음
create policy "no_anonymous_medications" on public.medications as restrictive for insert to authenticated
  with check (coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) is false);
