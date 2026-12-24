create type public.order_status as enum ('pending', 'paid', 'shipped', 'cancelled');

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  price integer not null check (price >= 0),
  stock integer not null default 0,
  is_active boolean not null default true
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete restrict,
  status public.order_status not null default 'pending',
  recipient text not null,
  phone text not null,
  address text not null,
  created_at timestamptz not null default now()
);

create table public.order_items (
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  quantity integer not null default 1 check (quantity > 0),
  unit_price integer not null,
  primary key (order_id, product_id)
);

-- app_metadata는 사용자가 바꿀 수 없다 (서비스 키로만 변경)
create function public.is_shop_admin()
returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create policy "판매중 상품 공개" on public.products
  for select using (is_active);

create policy "관리자 상품 관리" on public.products
  for all to authenticated
  using ((select public.is_shop_admin())) with check ((select public.is_shop_admin()));

create policy "내 주문 조회" on public.orders
  for select to authenticated using (user_id = (select auth.uid()));

create policy "내 주문 생성" on public.orders
  for insert to authenticated with check (user_id = (select auth.uid()));

create policy "주문은 대기 상태로만 생성" on public.orders
  as restrictive for insert to authenticated with check (status = 'pending');

create policy "관리자 주문 조회" on public.orders
  for select to authenticated using ((select public.is_shop_admin()));

create policy "관리자 주문 상태 변경" on public.orders
  for update to authenticated
  using ((select public.is_shop_admin())) with check ((select public.is_shop_admin()));

create policy "내 주문 상품 조회" on public.order_items
  for select to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_items.order_id and o.user_id = (select auth.uid())
    )
  );

-- 주문 상품은 서버가 가격을 확인한 뒤 서비스 키로 넣는다
