-- 배포 전 정책 정리
drop policy "임시 전체 허용" on entries;

create policy "우리집 내역 보기" on entries for select to authenticated
  using (user_id = auth.uid() or household_id in (select my_household_ids()));
create policy "내 내역 쓰기" on entries for insert to authenticated
  with check (
    user_id = auth.uid()
    and (household_id is null or household_id in (select my_household_ids()))
  );
create policy "내 내역 고치기" on entries for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (household_id is null or household_id in (select my_household_ids()))
  );
create policy "내 내역 지우기" on entries for delete to authenticated
  using (user_id = auth.uid());

-- 마감한 달은 본인 내역이라도 못 고침
create policy "마감된 달 수정 금지" on entries as restrictive for update to authenticated
  using (
    not exists (
      select 1 from month_closings c
      where c.household_id = entries.household_id
        and c.month = date_trunc('month', entries.spent_on)::date
    )
  );
create policy "마감된 달 삭제 금지" on entries as restrictive for delete to authenticated
  using (
    not exists (
      select 1 from month_closings c
      where c.household_id = entries.household_id
        and c.month = date_trunc('month', entries.spent_on)::date
    )
  );

create view monthly_totals with (security_invoker = true) as
  select household_id, date_trunc('month', spent_on)::date as month, category, sum(amount) as total
  from entries
  group by household_id, date_trunc('month', spent_on)::date, category;
