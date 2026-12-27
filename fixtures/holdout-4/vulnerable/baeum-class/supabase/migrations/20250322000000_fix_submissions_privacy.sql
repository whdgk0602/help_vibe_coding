-- 다른 학생의 과제가 보인다는 제보가 있어 본인 과제만 보이게 수정
drop policy if exists "Enable read access for all users" on public.submissions;

create policy "본인 과제만 조회" on public.submissions
  for select to authenticated
  using (student_id = auth.uid());

create policy "선생님은 과제 조회" on public.submissions
  for select to authenticated
  using (public.is_teacher(auth.uid()));
