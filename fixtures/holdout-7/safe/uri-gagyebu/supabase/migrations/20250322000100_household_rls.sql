alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;
alter table public.entries enable row level security;

create policy "우리 집 조회" on public.households
  for select to authenticated
  using (id in (select private.my_household_ids()));

create policy "내 소속 조회" on public.household_members
  for select to authenticated using (user_id = auth.uid());
create policy "나가기" on public.household_members
  for delete to authenticated using (user_id = auth.uid());

create policy "초대 조회: 구성원 또는 초대받은 사람" on public.household_invites
  for select to authenticated
  using (
    household_id in (select private.my_household_ids())
    or email = lower(auth.jwt() ->> 'email')
  );
create policy "구성원이 초대" on public.household_invites
  for insert to authenticated
  with check (household_id in (select private.my_household_ids()));
create policy "초대 취소" on public.household_invites
  for delete to authenticated
  using (household_id in (select private.my_household_ids()));

create policy "우리 집 내역" on public.entries
  for all to authenticated
  using (household_id in (select private.my_household_ids()))
  with check (household_id in (select private.my_household_ids()));
