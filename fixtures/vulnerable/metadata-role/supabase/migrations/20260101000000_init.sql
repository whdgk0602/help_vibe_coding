-- 상담사는 모든 회원의 상담 기록을 본다.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text
);
create table public.consultations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  phone text not null,
  concern text not null default '',
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
alter table public.consultations enable row level security;
create policy "own profile" on public.profiles for all to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "own consultations" on public.consultations for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "counselors read" on public.consultations for select to authenticated using ((auth.jwt() -> 'user_metadata' ->> 'role') = 'counselor');
create policy "counselors edit" on public.consultations for update to authenticated using ((auth.jwt() -> 'user_metadata' ->> 'role') = 'counselor');

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, nickname) values (new.id, new.raw_user_meta_data ->> 'name');
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
