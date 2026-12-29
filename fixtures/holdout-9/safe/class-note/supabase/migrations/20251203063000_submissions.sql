create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  course_id bigint not null references public.courses (id) on delete cascade,
  student_id uuid not null references auth.users (id) on delete cascade,
  content text not null,
  score smallint check (score between 0 and 100),
  feedback text,
  submitted_at timestamptz not null default now()
);
create index submissions_course_idx on public.submissions (course_id);

alter table public.submissions enable row level security;

create policy submissions_select on public.submissions for select to authenticated
  using (
    student_id = (select auth.uid())
    or course_id in (select c.id from public.courses c where c.teacher_id = (select auth.uid()))
  );

create policy submissions_insert on public.submissions for insert to authenticated
  with check (
    student_id = (select auth.uid())
    and score is null
    and exists (
      select 1 from public.enrollments e
      where e.course_id = submissions.course_id and e.student_id = (select auth.uid())
    )
  );

-- 채점 전까지만 고칠 수 있다. 채점은 서버에서 한다
create policy submissions_update on public.submissions for update to authenticated
  using (student_id = (select auth.uid()) and score is null)
  with check (student_id = (select auth.uid()) and score is null);
