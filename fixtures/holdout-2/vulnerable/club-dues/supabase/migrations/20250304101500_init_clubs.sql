-- 모임 / 회원 / 회비
create type public.club_role as enum ('manager', 'member');

create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  region text,
  invite_code text not null unique default substr(md5(random()::text), 1, 8),
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.club_members (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.club_role not null default 'member',
  joined_at timestamptz not null default now(),
  unique (club_id, user_id)
);

create table public.dues_payments (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  payer_id uuid not null references auth.users (id) on delete cascade,
  dues_month date not null,
  amount integer not null check (amount > 0),
  depositor_name text not null,
  depositor_phone text,
  refund_account text,
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

create index dues_payments_club_month_idx on public.dues_payments (club_id, dues_month);

create function public.is_club_member(p_club uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.club_members m
    where m.club_id = p_club and m.user_id = auth.uid()
  );
$$;

create function public.is_club_manager(p_club uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.club_members m
    where m.club_id = p_club and m.user_id = auth.uid() and m.role = 'manager'
  );
$$;

alter table public.clubs enable row level security;
alter table public.club_members enable row level security;
alter table public.dues_payments enable row level security;

create policy "모임 회원만 모임 조회" on public.clubs
  for select to authenticated using (public.is_club_member(id));

create policy "모임장만 모임 수정" on public.clubs
  for update to authenticated
  using (public.is_club_manager(id)) with check (public.is_club_manager(id));

create policy "같은 모임 회원 목록 조회" on public.club_members
  for select to authenticated using (public.is_club_member(club_id));

create policy "모임 탈퇴" on public.club_members
  for delete to authenticated using (user_id = auth.uid());

create policy "모임 회원만 회비 내역 조회" on public.dues_payments
  for select to authenticated
  using (
    exists (
      select 1 from public.club_members cm
      where cm.club_id = club_id
        and cm.user_id = auth.uid()
    )
  );

create policy "본인 회비 등록" on public.dues_payments
  for insert to authenticated
  with check (payer_id = auth.uid() and public.is_club_member(club_id));

create policy "모임장이 입금 확인" on public.dues_payments
  for update to authenticated
  using (public.is_club_manager(club_id))
  with check (public.is_club_manager(club_id));
