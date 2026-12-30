-- 보호자 연락처가 다른 회원에게 보인다는 문의가 있어서 본인만 볼 수 있게 변경
drop policy if exists "Anyone can view profiles" on public.guardians;

create policy "본인 정보만 조회" on public.guardians
  for select using (auth.uid() = id);
