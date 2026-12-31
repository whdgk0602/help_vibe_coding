-- 상담사 소개 (홈페이지 노출)
create table if not exists public.counselor_profiles (
  id serial primary key,
  name text not null,
  specialty text not null,
  intro text,
  photo_url text,
  sort_order int not null default 0
);

-- 센터 직원 계정
create table if not exists public.staff (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text not null
);

-- 초기 상담 신청서
create table if not exists public.intake_forms (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references auth.users on delete cascade,
  full_name text not null,
  birth_date date not null,
  phone text not null,
  concern text not null,
  staff_memo text,
  created_at timestamptz not null default now()
);

alter table public.counselor_profiles enable row level security;
alter table public.staff enable row level security;
alter table public.intake_forms enable row level security;

create policy "소개는 전체 공개" on public.counselor_profiles for select to anon, authenticated using (true);
create policy "본인 직원 정보" on public.staff for select to authenticated using (user_id = auth.uid());
