-- Profiles are created by the signup trigger. Users may only edit the two harmless columns,
-- so nobody can switch on is_admin for themselves.
revoke insert, update, delete, truncate on public.profiles from anon, authenticated;
grant update (display_name, timezone) on public.profiles to authenticated;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger create_profile_after_signup
  after insert on auth.users
  for each row execute procedure public.create_profile_for_new_user();

create or replace function public.current_user_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false);
$$;

create policy "admins read profiles" on public.profiles
  for select to authenticated using (public.current_user_is_admin());
create policy "admins read habits" on public.habits
  for select to authenticated using (public.current_user_is_admin());
