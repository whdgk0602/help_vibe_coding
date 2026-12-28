alter table public.coach_clients enable row level security;
alter table public.intake_forms  enable row level security;
alter table public.check_ins     enable row level security;
alter table public.exercises     enable row level security;

-- coach_clients: the client picks their coach
create policy "see own relationships" on public.coach_clients
  for select to authenticated using (auth.uid() in (coach_id, client_id));
create policy "client joins coach" on public.coach_clients
  for insert to authenticated with check (client_id = auth.uid());
create policy "client leaves coach" on public.coach_clients
  for delete to authenticated using (client_id = auth.uid());

-- intake_forms
create policy "client manages own intake" on public.intake_forms
  for all to authenticated
  using (client_id = auth.uid()) with check (client_id = auth.uid());
create policy "coach reads client intake" on public.intake_forms
  for select to authenticated
  using (
    exists (
      select 1 from public.coach_clients cc
      where cc.coach_id = auth.uid()
        and cc.client_id = client_id
    )
  );

-- check_ins
create policy "client manages own check-ins" on public.check_ins
  for all to authenticated
  using (client_id = auth.uid()) with check (client_id = auth.uid());
create policy "coach reads client check-ins" on public.check_ins
  for select to authenticated
  using (
    exists (
      select 1 from public.coach_clients cc
      where cc.coach_id = auth.uid()
        and cc.client_id = check_ins.client_id
    )
  );

-- exercise library
create policy "library is readable" on public.exercises for select using (true);
