-- profiles
create policy "profiles_select" on profiles for select using (auth.uid() is not null);
create policy "profiles_insert" on profiles for insert with check (auth.uid() = id);
create policy "profiles_update" on profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- lessons
create policy "lessons_select" on lessons for select using (auth.uid() in (student_id, tutor_id));
create policy "lessons_insert" on lessons for insert with check (auth.uid() = student_id);

-- payouts
create policy "payouts_select_own" on payouts for select using (auth.uid() = tutor_id);
create policy "Service role can manage payouts" on payouts for all using (true) with check (true);
