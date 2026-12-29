-- 메모 하나에 항목별 점수를 넣을 수 있게 구조 변경
begin;

create table interview_notes_v2 (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references applicants (id) on delete cascade,
  interviewer_id uuid not null references auth.users (id),
  interviewer_email varchar(200) not null,
  skill_score smallint check (skill_score between 1 and 5),
  culture_score smallint check (culture_score between 1 and 5),
  comment text not null,
  created_at timestamptz default now()
);

insert into interview_notes_v2 (id, applicant_id, interviewer_id, interviewer_email, comment, created_at)
select id, applicant_id, interviewer_id, interviewer_email, comment, created_at
from interview_notes;

drop table interview_notes;
alter table interview_notes_v2 rename to interview_notes;
create index interview_notes_applicant_idx on interview_notes (applicant_id);

commit;
