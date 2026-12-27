create table public.members (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null,
  manner_score numeric(4, 1) not null default 36.5,
  phone text,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.members (id) on delete cascade,
  title text not null,
  description text not null default '',
  price integer not null check (price >= 0),
  status text not null default 'selling' check (status in ('selling', 'reserved', 'sold', 'hidden')),
  created_at timestamptz not null default now()
);

alter table public.members enable row level security;
alter table public.items enable row level security;

create policy "회원 공개 정보" on public.members for select using (true);
create policy "본인 가입 정보 등록" on public.members for insert to authenticated with check (id = auth.uid());
create policy "본인 정보 수정" on public.members for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- phone은 API로 내보내지 않는다. 공개 컬럼만 읽기 허용
revoke select, insert, update on public.members from anon, authenticated;
grant select (id, nickname, manner_score, verified, created_at) on public.members to anon, authenticated;
grant insert (id, nickname, phone) on public.members to authenticated;
grant update (nickname, phone) on public.members to authenticated;

create policy "판매글 보기" on public.items for select
  using (status <> 'hidden' or seller_id = auth.uid());
create policy "판매글 등록" on public.items for insert to authenticated with check (seller_id = auth.uid());
create policy "내 판매글 수정" on public.items for update to authenticated
  using (seller_id = auth.uid()) with check (seller_id = auth.uid());
create policy "내 판매글 삭제" on public.items for delete to authenticated using (seller_id = auth.uid());
