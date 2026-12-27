create table if not exists public.group_buys (
  id bigserial primary key,
  host_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text,
  price integer not null check (price >= 0),
  goal_count integer not null default 10,
  status text not null default 'open' check (status in ('open', 'closed', 'shipped')),
  closes_at timestamptz not null default now() + interval '14 days'
);

create table if not exists public.orders (
  id bigserial primary key,
  group_buy_id bigint not null references public.group_buys(id),
  buyer_id uuid not null references auth.users(id),
  quantity integer not null default 1,
  receiver_name text not null,
  phone text not null,
  address text not null
);

alter table public.group_buys enable row level security;
alter table public.orders enable row level security;

create policy "공구 전체 공개" on public.group_buys for select using (true);
create policy "로그인하면 공구 개설 가능" on public.group_buys
  for insert with check (auth.role() = 'authenticated');
create policy "총대만 수정" on public.group_buys
  for update using (auth.uid() = host_id);
create policy "총대만 삭제" on public.group_buys
  for delete using (auth.uid() = host_id);

create policy "내 주문 조회" on public.orders for select using (auth.uid() = buyer_id);
create policy "내 주문 등록" on public.orders for insert with check (auth.uid() = buyer_id);
