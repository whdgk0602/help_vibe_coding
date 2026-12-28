-- 상세 페이지를 열 때 조회수 +1 (비회원 포함)
create policy "조회수 업데이트" on listings for update using (true) with check (true);

-- 신고
create table reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  listing_id bigint not null references listings(id) on delete cascade,
  reason text not null,
  reporter_phone text,
  handled boolean not null default false,
  created_at timestamptz not null default now()
);
alter table reports enable row level security;

create policy "신고 접수" on reports for insert to authenticated
  with check (reporter_id = auth.uid());
create policy "내 신고 조회" on reports for select to authenticated
  using (reporter_id = auth.uid());

-- 운영자 화면
create policy "운영자 신고 조회" on reports for select to authenticated
  using ((auth.jwt() -> 'user_metadata' ->> 'role') = 'admin');
create policy "운영자 신고 처리" on reports for update to authenticated
  using ((auth.jwt() -> 'user_metadata' ->> 'role') = 'admin');
