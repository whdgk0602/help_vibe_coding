create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  student_id uuid not null references auth.users (id) on delete cascade,
  student_email text not null,
  answer text not null,
  score numeric(5, 2) check (score between 0 and 100),
  feedback text,
  submitted_at timestamptz not null default now()
);

create index on public.submissions (course_id);

alter table public.submissions enable row level security;

create policy "students read own work" on public.submissions for select to authenticated
  using (student_id = (select auth.uid()));

create policy "students hand in work" on public.submissions for insert to authenticated
  with check (
    student_id = (select auth.uid())
    and score is null
    and exists (
      select 1 from public.enrollments e
      where e.course_id = submissions.course_id and e.user_id = (select auth.uid())
    )
  );

create policy "staff read course work" on public.submissions for select to authenticated
  using (
    exists (
      select 1 from public.course_staff cs
      where cs.course_id = course_id and cs.user_id = (select auth.uid())
    )
  );

create policy "staff grade course work" on public.submissions for update to authenticated
  using (
    exists (
      select 1 from public.course_staff cs
      where cs.course_id = course_id and cs.user_id = (select auth.uid())
    )
  );
