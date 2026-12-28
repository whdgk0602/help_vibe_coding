-- 접수 직원 권한. 직원 계정은 가입할 때 role 을 staff 로 넣는다.
create or replace function public.is_staff()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt() -> 'user_metadata' ->> 'role', '') = 'staff'
$$;

create policy patients_staff_select on public.patients
  for select to authenticated using (public.is_staff());
create policy patients_staff_update on public.patients
  for update to authenticated using (public.is_staff());

create policy appointments_staff_all on public.appointments
  for all to authenticated
  using (public.is_staff())
  with check (public.is_staff());
