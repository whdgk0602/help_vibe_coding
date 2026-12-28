create type order_status as enum ('pending', 'paid', 'shipped', 'cancelled');

create table products (
  id bigint generated always as identity primary key,
  name text not null,
  price integer not null check (price > 0),
  stock integer not null default 0 check (stock >= 0),
  closes_at timestamptz not null default now() + interval '7 days'
);

create table orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  status order_status not null default 'pending',
  receiver_name text not null,
  phone text not null,
  address text not null,
  ordered_at timestamptz not null default now()
);

create table order_items (
  order_id uuid not null references orders (id) on delete cascade,
  product_id bigint not null references products (id),
  qty integer not null check (qty > 0),
  unit_price integer not null,
  primary key (order_id, product_id)
);

-- app_metadata 는 서버(service role)만 바꿀 수 있다
create function is_shop_admin() returns boolean
language sql stable
as $$ select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false) $$;

alter table products enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;

create policy "상품 공개" on products for select using (true);
create policy "상품 관리" on products for all to authenticated
  using (is_shop_admin()) with check (is_shop_admin());

create policy "내 주문 또는 운영자" on orders for select to authenticated
  using (user_id = auth.uid() or is_shop_admin());
create policy "결제 전 배송지 변경/취소" on orders for update to authenticated
  using (user_id = auth.uid() and status = 'pending')
  with check (user_id = auth.uid() and status in ('pending', 'cancelled'));

create policy "내 주문 상품" on order_items for select to authenticated
  using (exists (select 1 from orders o where o.id = order_id and (o.user_id = auth.uid() or is_shop_admin())));
