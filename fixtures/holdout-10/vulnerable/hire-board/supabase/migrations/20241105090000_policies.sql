create policy "공고 조회" on job_posts for select
  using (status = 'open' or created_by = auth.uid());
create policy "공고 등록" on job_posts for insert to authenticated
  with check (created_by = auth.uid());
create policy "공고 수정" on job_posts for update to authenticated
  using (created_by = auth.uid());

create policy "지원자 본인 조회" on applicants for select to authenticated
  using (user_id = auth.uid());
create policy "지원하기" on applicants for insert to authenticated
  with check (user_id = auth.uid() and stage = 'applied');

-- 채용 담당자는 지원자 전체 관리
create policy "담당자 전체 관리" on applicants for all to authenticated
  using ((auth.jwt() -> 'user_metadata' ->> 'role') = 'recruiter')
  with check ((auth.jwt() -> 'user_metadata' ->> 'role') = 'recruiter');

create policy "면접관 본인 메모" on interview_notes for all to authenticated
  using (interviewer_id = auth.uid())
  with check (interviewer_id = auth.uid());
