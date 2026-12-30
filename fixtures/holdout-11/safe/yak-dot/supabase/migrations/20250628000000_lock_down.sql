-- 출시 준비: 개발용 정책을 모두 지우고 본인 것만 접근하도록 다시 만든다
do $$
declare
  p record;
begin
  for p in
    select policyname, tablename
      from pg_policies
     where schemaname = 'public'
       and tablename in ('medications', 'intake_logs', 'health_profiles')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['medications', 'intake_logs', 'health_profiles']
  loop
    execute format(
      'create policy owner_only on public.%I for all to authenticated
         using ((select auth.uid()) = user_id)
         with check ((select auth.uid()) = user_id)', t);
  end loop;
end;
$$;
