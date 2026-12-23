-- RLS를 켜지 않은 회원 프로필
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  phone text,
  created_at timestamptz not null default now()
);
