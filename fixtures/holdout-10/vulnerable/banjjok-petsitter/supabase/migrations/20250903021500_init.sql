-- 반쪽: 우리 동네 펫시터 매칭
create type public.booking_status as enum ('requested', 'accepted', 'completed', 'canceled');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null,
  phone text,
  address text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.sitters (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  intro text not null default '',
  region text not null,
  price_per_day integer not null check (price_per_day between 10000 and 500000),
  created_at timestamptz not null default now()
);

create table public.pets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  species text not null check (species in ('dog', 'cat', 'etc')),
  medical_note text
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  guardian_id uuid not null references public.profiles (id) on delete cascade,
  sitter_id uuid not null references public.sitters (user_id),
  pet_name text not null,
  start_date date not null,
  end_date date not null,
  visit_address text not null,
  door_password text,
  status public.booking_status not null default 'requested',
  created_at timestamptz not null default now(),
  constraint bookings_period check (end_date >= start_date)
);
create index bookings_sitter_idx on public.bookings (sitter_id, start_date);

alter table public.profiles enable row level security;
alter table public.sitters enable row level security;
alter table public.pets enable row level security;
alter table public.bookings enable row level security;

-- 가입하면 프로필 자동 생성
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, nickname)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nickname', '집사'));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create policy "본인 프로필 조회" on public.profiles
  for select to authenticated using (auth.uid() = id);
create policy "본인 프로필 수정" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

create policy "시터 목록은 누구나" on public.sitters for select using (true);
create policy "시터 등록" on public.sitters
  for insert to authenticated with check (auth.uid() = user_id);
create policy "시터 정보 수정" on public.sitters
  for update to authenticated using (auth.uid() = user_id);

create policy "내 반려동물" on public.pets
  for all to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create policy "예약 당사자 조회" on public.bookings
  for select to authenticated using (auth.uid() in (guardian_id, sitter_id));
create policy "예약 신청" on public.bookings
  for insert to authenticated with check (auth.uid() = guardian_id);
create policy "보호자가 예약 수정" on public.bookings
  for update to authenticated
  using (auth.uid() = guardian_id) with check (auth.uid() = guardian_id);
