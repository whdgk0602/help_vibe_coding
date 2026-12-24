-- 직원 화면(/staff) 오픈: 직원은 전체 환자와 예약을 볼 수 있어야 함
create or replace function public.is_staff()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt() -> 'user_metadata' ->> 'role', '') in ('staff', 'doctor');
$$;

create policy "직원 환자정보 조회" on public.patients
  for select to authenticated using (public.is_staff());

create policy "직원 예약 관리" on public.appointments
  for all to authenticated
  using (public.is_staff())
  with check (public.is_staff());
