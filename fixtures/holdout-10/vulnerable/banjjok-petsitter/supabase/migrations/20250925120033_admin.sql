-- 운영자 화면용. profiles 정책에서 profiles를 다시 읽으면 무한 재귀가 나서 함수로 분리
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;

create policy "운영자는 모든 프로필 조회" on public.profiles
  for select to authenticated using (public.is_admin());
create policy "운영자는 모든 예약 조회" on public.bookings
  for select to authenticated using (public.is_admin());
create policy "운영자는 예약 상태 변경" on public.bookings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
