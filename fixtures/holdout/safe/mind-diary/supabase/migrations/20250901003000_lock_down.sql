-- 출시 전 권한 정리: 개발용 정책을 걷어내고 본인만 접근하게 한다
drop policy if exists "dev_all" on public.diaries;

do $$
declare
  t text;
begin
  foreach t in array array['diaries', 'emergency_contacts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      t || '_owner', t
    );
    execute format('revoke all on public.%I from anon', t);
  end loop;
end;
$$;

-- 잠근 일기는 본인도 고치거나 지울 수 없음 (잠그는 것 자체는 가능)
create policy "잠근 일기 수정 금지" on public.diaries
  as restrictive for update to authenticated
  using (not locked)
  with check (true);

create policy "잠근 일기 삭제 금지" on public.diaries
  as restrictive for delete to authenticated
  using (not locked);

-- mood_logs는 기존 정책을 그대로 두고 제한 정책을 얹는다
create policy "mood_logs 본인만" on public.mood_logs
  as restrictive for all
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
