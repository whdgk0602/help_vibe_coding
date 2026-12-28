create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  place text,
  starts_at timestamptz not null,
  created_by uuid not null references auth.users on delete cascade
);

create table if not exists event_rsvps (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events on delete cascade,
  member_id uuid not null references auth.users on delete cascade,
  attending boolean not null default true,
  memo text,
  unique (event_id, member_id)
);

alter table events enable row level security;
alter table event_rsvps enable row level security;

create policy "행사는 모두 볼 수 있음" on events for select using (true);
create policy "행사 등록" on events for insert to authenticated with check (created_by = auth.uid());
create policy "행사 수정" on events for update to authenticated using (created_by = auth.uid());
create policy "행사 삭제" on events for delete to authenticated using (created_by = auth.uid());

create policy "참석자 명단 조회" on event_rsvps for select to authenticated using (true);
create policy "참석 신청" on event_rsvps for insert to authenticated with check (member_id = auth.uid());
create policy "참석 변경" on event_rsvps for update using (auth.role() = 'authenticated');
create policy "참석 취소" on event_rsvps for delete using (member_id = auth.uid());
