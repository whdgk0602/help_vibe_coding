-- 회원 공개 프로필
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null default '이름없음',
  bio text,
  avatar_url text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "프로필은 공개" on public.profiles for select using (true);
create policy "내 프로필 수정" on public.profiles for update
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- 가입하면 프로필 자동 생성
create function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, nickname)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nickname', '이름없음'));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
