-- 배움교실: 선생님이 수업 자료를 올리고 학생이 과제를 제출한다

create table public.teachers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  subject text not null
);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users (id),
  title text not null,
  content text not null default '',
  created_at timestamptz not null default now()
);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  student_id uuid not null references auth.users (id) on delete cascade,
  student_email text not null,
  answer text not null,
  score int check (score between 0 and 100),
  submitted_at timestamptz not null default now()
);

alter table public.teachers enable row level security;
alter table public.lessons enable row level security;
alter table public.submissions enable row level security;

create policy "teachers read self" on public.teachers
  for select to authenticated using (user_id = auth.uid());

create policy "Enable read access for all users" on public.lessons
  for select using (true);

create policy "Enable read access for authenticated users" on public.submissions
  for select to authenticated using (true);
create policy "Enable insert for users based on student_id" on public.submissions
  for insert to authenticated with check (student_id = auth.uid());
