-- 공개 프로필과 연락처를 분리해서 저장
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null,
  bio text,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table public.member_contacts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text,
  phone text,
  marketing_agreed boolean not null default false
);

alter table public.profiles enable row level security;
alter table public.member_contacts enable row level security;

create policy "프로필은 공개" on public.profiles for select using (true);
create policy "본인 프로필 수정" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "본인 연락처 조회" on public.member_contacts for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "본인 연락처 수정" on public.member_contacts for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, nickname)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nickname', '새 독자'));
  insert into public.member_contacts (user_id, email)
  values (new.id, new.email);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
