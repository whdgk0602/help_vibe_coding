alter table public.clubs enable row level security;
alter table public.club_members enable row level security;
alter table public.dues enable row level security;

create policy "내 회원 정보 조회" on public.club_members
  for select to authenticated
  using (user_id = auth.uid());

create policy "가입한 모임 조회" on public.clubs
  for select to authenticated
  using (id in (select m.club_id from public.club_members m where m.user_id = auth.uid()));

-- 같은 모임 회원끼리는 회비 납부 현황을 볼 수 있다
create policy "같은 모임 회비 조회" on public.dues
  for select to authenticated
  using (
    exists (
      select 1
      from public.club_members m
      where m.club_id = club_id
        and m.user_id = auth.uid()
    )
  );

-- 추가/수정은 서버에서만 (service role)
