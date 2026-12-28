-- 모임 장부: 모임, 회원, 월 회비
create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  invite_code text not null unique default substr(md5(random()::text), 1, 8),
  created_at timestamptz not null default now()
);

create table public.club_members (
  club_id uuid not null references public.clubs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('member', 'treasurer')),
  joined_at timestamptz not null default now(),
  primary key (club_id, user_id)
);

create table public.dues (
  id bigint generated always as identity primary key,
  club_id uuid not null references public.clubs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  month date not null,
  amount integer not null check (amount >= 0),
  payer_phone text,
  refund_account text,
  paid_at timestamptz,
  unique (club_id, user_id, month)
);

create index dues_club_month_idx on public.dues (club_id, month);
