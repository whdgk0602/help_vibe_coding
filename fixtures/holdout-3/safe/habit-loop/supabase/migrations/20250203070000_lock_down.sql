-- before launch: turn RLS on everywhere and replace the prototype policies
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'habits', 'check_ins'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "dev all" on public.%I', t);
  end loop;
end
$$;

alter policy "check_ins access" on public.check_ins
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "own habits" on public.habits
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "own profile" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "edit own profile" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
