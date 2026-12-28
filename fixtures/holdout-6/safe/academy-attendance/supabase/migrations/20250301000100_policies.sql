-- 정책끼리 서로 참조하면 무한 재귀가 생기므로 함수로 분리
create function public.teaches_class(p_class_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.classes c
    where c.id = p_class_id and c.teacher_id = auth.uid()
  )
$$;

create function public.attends_class(p_class_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.enrollments e
    where e.class_id = p_class_id and e.student_id = auth.uid()
  )
$$;

create function public.teaches_student(p_student_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.enrollments e
    join public.classes c on c.id = e.class_id
    where e.student_id = p_student_id and c.teacher_id = auth.uid()
  )
$$;

alter table public.classes enable row level security;
alter table public.student_profiles enable row level security;
alter table public.enrollments enable row level security;
alter table public.attendance enable row level security;

revoke all on public.classes, public.student_profiles, public.enrollments, public.attendance from anon;

create policy classes_select on public.classes for select to authenticated
  using (teacher_id = auth.uid() or public.attends_class(id));
create policy classes_insert on public.classes for insert to authenticated
  with check (teacher_id = auth.uid());
create policy classes_update on public.classes for update to authenticated
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());
create policy classes_delete on public.classes for delete to authenticated
  using (teacher_id = auth.uid());

create policy student_profiles_select on public.student_profiles for select to authenticated
  using (user_id = auth.uid() or public.teaches_student(user_id));
create policy student_profiles_insert on public.student_profiles for insert to authenticated
  with check (user_id = auth.uid());
create policy student_profiles_update on public.student_profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy enrollments_select on public.enrollments for select to authenticated
  using (student_id = auth.uid() or public.teaches_class(class_id));
create policy enrollments_insert on public.enrollments for insert to authenticated
  with check (student_id = auth.uid());
create policy enrollments_delete on public.enrollments for delete to authenticated
  using (student_id = auth.uid());

-- 출결은 담당 선생님만 기록하고, 학생은 자기 기록만 조회
create policy attendance_select on public.attendance for select to authenticated
  using (student_id = auth.uid() or public.teaches_class(class_id));
create policy attendance_insert on public.attendance for insert to authenticated
  with check (recorded_by = auth.uid() and public.teaches_class(class_id));
create policy attendance_update on public.attendance for update to authenticated
  using (public.teaches_class(class_id))
  with check (recorded_by = auth.uid() and public.teaches_class(class_id));
