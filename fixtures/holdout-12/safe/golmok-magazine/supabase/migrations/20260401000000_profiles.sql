-- 골목매거진: 동네 필자들이 글을 쓰는 웹진
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null default '이웃',
  bio text,
  avatar_url text,
  email text,              -- 원고료 안내 메일용, 화면에는 쓰지 않음
  payout_account text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "필자 소개는 공개" on public.profiles for select using (true);
create policy "내 프로필 수정" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- 행은 공개지만 이메일/계좌 컬럼은 API로 내보내지 않는다
revoke all on public.profiles from anon, authenticated;
grant select (id, nickname, bio, avatar_url, created_at) on public.profiles to anon, authenticated;
grant update (nickname, bio, avatar_url) on public.profiles to authenticated;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
