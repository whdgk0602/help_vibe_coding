-- 동네 중고거래
create table public.listings (
  id bigint generated always as identity primary key,
  seller_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  description text,
  price integer not null check (price >= 0),
  status text not null default 'selling' check (status in ('selling', 'reserved', 'sold', 'hidden')),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, seller_id)
);

-- 전화번호와 직거래 주소는 매물과 분리해서 본인만 본다
create table public.private_contacts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone text,
  address text
);

alter table public.listings enable row level security;
alter table public.private_contacts enable row level security;

create policy "매물 목록 공개" on public.listings for select
  using (status <> 'hidden' or seller_id = auth.uid());
create policy "매물 등록" on public.listings for insert to authenticated
  with check (seller_id = auth.uid());
create policy "매물 수정" on public.listings for update to authenticated
  using (seller_id = auth.uid());
create policy "매물 삭제" on public.listings for delete to authenticated
  using (seller_id = auth.uid());

create policy "내 연락처" on public.private_contacts for all to authenticated
  using (user_id = auth.uid());
