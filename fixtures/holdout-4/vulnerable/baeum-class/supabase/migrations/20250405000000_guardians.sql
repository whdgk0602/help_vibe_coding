-- 보호자 연락처 (결석 알림용)
create table public.guardians (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users (id) on delete cascade,
  guardian_name text not null,
  phone text not null,
  relation text not null default '부모'
);

create policy "본인 보호자 조회" on public.guardians
  for select to authenticated using (student_id = auth.uid());
create policy "본인 보호자 등록" on public.guardians
  for insert to authenticated with check (student_id = auth.uid());
create policy "본인 보호자 수정" on public.guardians
  for update to authenticated using (student_id = auth.uid()) with check (student_id = auth.uid());
create policy "본인 보호자 삭제" on public.guardians
  for delete to authenticated using (student_id = auth.uid());
