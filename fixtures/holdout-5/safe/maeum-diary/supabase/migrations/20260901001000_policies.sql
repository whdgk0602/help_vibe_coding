-- 일기: 기본 허용 + 본인 제한(restrictive)
create policy "로그인 사용자 허용" on public.diaries
  for all to authenticated using (true) with check (true);
create policy "본인 일기로 제한" on public.diaries
  as restrictive for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 상담 기록: 본인 또는 상담사. 역할은 서버만 바꿀 수 있는 app_metadata에서 읽는다
create policy "상담 기록 조회" on public.counsel_notes
  for select to authenticated
  using (
    user_id = auth.uid()
    or (auth.jwt() -> 'app_metadata' ->> 'role') = 'counselor'
  );
create policy "상담사 기록 작성" on public.counsel_notes
  for insert to authenticated
  with check (
    counselor_id = auth.uid()
    and (auth.jwt() -> 'app_metadata' ->> 'role') = 'counselor'
  );
