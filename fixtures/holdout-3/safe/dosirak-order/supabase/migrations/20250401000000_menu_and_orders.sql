create table public.menus (
  id int generated always as identity primary key,
  name text not null,
  price int not null check (price > 0),
  image_path text,
  is_sold_out boolean not null default false
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  receiver_phone text not null,
  delivery_address text not null,
  delivery_date date not null,
  status text not null default 'pending' check (status in ('pending', 'paid', 'closed')),
  created_at timestamptz not null default now()
);

create table public.order_items (
  order_id uuid not null references public.orders (id) on delete cascade,
  menu_id int not null references public.menus (id),
  quantity int not null default 1 check (quantity between 1 and 50),
  primary key (order_id, menu_id)
);

create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  code text not null,
  used_at timestamptz,
  unique (user_id, code)
);

alter table public.menus enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.coupons enable row level security;

create policy "메뉴판 공개" on public.menus for select using (true);

create policy "내 주문 조회" on public.orders
  for select to authenticated using (user_id = auth.uid());
create policy "내 주문 생성" on public.orders
  for insert to authenticated with check (user_id = auth.uid() and status = 'pending');

create policy "내 주문 항목 조회" on public.order_items
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.user_id = auth.uid()));
create policy "결제 전 주문에만 항목 추가" on public.order_items
  for insert to authenticated
  with check (exists (
    select 1 from public.orders o
    where o.id = order_id and o.user_id = auth.uid() and o.status = 'pending'
  ));

create policy "내 쿠폰 조회" on public.coupons
  for select to authenticated using (user_id = auth.uid());
