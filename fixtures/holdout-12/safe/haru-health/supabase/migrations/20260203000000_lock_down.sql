-- 오픈 전 권한 정리: 네 테이블 모두 본인 행만
drop policy if exists "dev only" on public.journals;

do $$
declare
  t text;
begin
  foreach t in array array['journals', 'medications', 'body_metrics', 'share_links'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using ((select auth.uid()) = user_id)
         with check ((select auth.uid()) = user_id)',
      t || '_owner_only', t
    );
    execute format('revoke all on public.%I from anon', t);
  end loop;
end
$$;

-- 남의 일기로 공유 링크를 만들 수 없도록 추가 제한
create policy "share own journal only" on public.share_links
  as restrictive for insert to authenticated
  with check (
    exists (select 1 from public.journals j where j.id = share_links.journal_id and j.user_id = auth.uid())
  );
