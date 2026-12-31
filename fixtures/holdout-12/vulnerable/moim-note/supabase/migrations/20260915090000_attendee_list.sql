-- 같은 모임 멤버끼리는 참석자 명단을 볼 수 있게 해달라는 요청
create policy "같은 모임 멤버는 명단 조회" on public.rsvps
  for select to authenticated
  using (
    exists (
      select 1 from public.moim_members mm
      where mm.moim_id = moim_id
        and mm.user_id = auth.uid()
    )
  );

create index rsvps_moim_idx on public.rsvps (moim_id);
