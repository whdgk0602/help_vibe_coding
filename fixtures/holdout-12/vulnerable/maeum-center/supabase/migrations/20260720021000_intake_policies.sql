create or replace function public.is_counselor()
returns boolean
language sql
stable
as $$
  select coalesce((auth.jwt() -> 'user_metadata' ->> 'role') = 'counselor', false);
$$;

create policy "신청서 조회: 본인 또는 상담사" on public.intake_forms
  for select to authenticated
  using (client_id = (select auth.uid()) or (select public.is_counselor()));

create policy "신청서 작성: 본인" on public.intake_forms
  for insert to authenticated
  with check (client_id = (select auth.uid()) and staff_memo is null);

create policy "신청서 메모: 상담사" on public.intake_forms
  for update to authenticated
  using ((select public.is_counselor()))
  with check ((select public.is_counselor()));
