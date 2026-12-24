alter table public.profiles enable row level security;
alter table public.passes enable row level security;
alter table public.classes enable row level security;
alter table public.reservations enable row level security;

-- 정책 안에서 profiles를 다시 읽으면 무한 재귀가 나서 함수로 분리
create function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create policy profiles_read on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_admin());
create policy profiles_update on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy passes_read on public.passes
  for select to authenticated using (user_id = auth.uid());
create policy passes_admin on public.passes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy classes_read on public.classes
  for select to authenticated using (true);

create policy reservations_own on public.reservations
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
