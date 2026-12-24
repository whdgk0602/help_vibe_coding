-- 환자 본인만 조회: 테이블마다 같은 정책을 만든다
do $$
declare
  t text;
begin
  foreach t in array array['patients', 'appointments', 'medical_notes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (patient_id = (select auth.uid()))',
      t || '_select_own', t
    );
  end loop;
end;
$$;

alter table public.doctors enable row level security;
create policy doctors_public on public.doctors for select to anon, authenticated using (true);

create policy patients_insert_own on public.patients
  for insert to authenticated with check (patient_id = (select auth.uid()));
create policy patients_update_own on public.patients
  for update to authenticated using (patient_id = (select auth.uid()));

-- 이름과 생년월일은 창구에서만 바꿀 수 있다
revoke update on public.patients from anon, authenticated;
grant update (phone, address) on public.patients to authenticated;

create policy appointments_insert_own on public.appointments
  for insert to authenticated
  with check (patient_id = (select auth.uid()) and status = 'requested');
create policy appointments_cancel_own on public.appointments
  for update to authenticated
  using (patient_id = (select auth.uid()) and status in ('requested', 'confirmed'))
  with check (patient_id = (select auth.uid()) and status in ('requested', 'cancelled'));
