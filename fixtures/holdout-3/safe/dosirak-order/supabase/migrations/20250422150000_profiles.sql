-- 후기 화면에 닉네임과 사진을 보여주려고 프로필은 공개하되,
-- 연락처와 주소 컬럼은 API 역할이 아예 읽지 못하게 컬럼 권한으로 막는다
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null,
  avatar_url text,
  phone text,
  address text
);

alter table public.profiles enable row level security;

revoke select on public.profiles from anon, authenticated;
grant select (id, nickname, avatar_url) on public.profiles to anon, authenticated;

create policy "닉네임 공개" on public.profiles for select using (true);
create policy "내 프로필 생성" on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy "내 프로필 수정" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- 본인 연락처는 이 함수로만 읽는다
create function public.my_profile()
returns setof public.profiles
language sql
stable
security definer
set search_path = ''
as $$
  select p.* from public.profiles p where p.id = auth.uid();
$$;
revoke execute on function public.my_profile() from public, anon;
grant execute on function public.my_profile() to authenticated;
