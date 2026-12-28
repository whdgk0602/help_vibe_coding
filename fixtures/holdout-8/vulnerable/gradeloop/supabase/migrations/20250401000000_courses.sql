create table public.courses (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  summary text not null default ''
);

create table public.course_staff (
  course_id uuid not null references public.courses (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (course_id, user_id)
);

create table public.enrollments (
  course_id uuid not null references public.courses (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (course_id, user_id)
);

create function public.add_teacher_to_staff() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.course_staff (course_id, user_id) values (new.id, new.teacher_id);
  return new;
end;
$$;

create trigger course_created after insert on public.courses
  for each row execute function public.add_teacher_to_staff();

alter table public.courses enable row level security;
alter table public.course_staff enable row level security;
alter table public.enrollments enable row level security;

create policy "catalog is public" on public.courses for select to anon, authenticated using (true);
create policy "create course" on public.courses for insert to authenticated with check (teacher_id = (select auth.uid()));
create policy "edit course" on public.courses for update to authenticated
  using (teacher_id = (select auth.uid())) with check (teacher_id = (select auth.uid()));

create policy "see own staff rows" on public.course_staff for select to authenticated
  using (user_id = (select auth.uid()));

create policy "see own enrollments" on public.enrollments for select to authenticated
  using (user_id = (select auth.uid()));
create policy "enroll self" on public.enrollments for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "leave course" on public.enrollments for delete to authenticated
  using (user_id = (select auth.uid()));
