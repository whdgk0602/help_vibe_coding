create table shipping_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users on delete cascade,
  recipient text not null,
  phone text,
  line1 text not null,
  postal_code text not null,
  country char(2) not null default 'US'
);

create table orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users on delete restrict,
  stripe_session_id text not null unique,
  receipt_email text not null,
  total_cents integer not null check (total_cents >= 0),
  status text not null default 'paid' check (status in ('paid', 'shipped', 'refunded')),
  placed_at timestamptz not null default now()
);

create table order_items (
  order_id uuid not null references orders (id) on delete cascade,
  product_id integer not null references products (id),
  quantity integer not null check (quantity between 1 and 50),
  unit_price_cents integer not null,
  primary key (order_id, product_id)
);

alter table shipping_addresses enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;

create policy "own addresses" on shipping_addresses for all to authenticated
  using (customer_id = (select auth.uid()))
  with check (customer_id = (select auth.uid()));

-- orders are written only by the Stripe webhook, customers just read them
create policy "own orders" on orders for select to authenticated
  using (customer_id = (select auth.uid()));

create policy "items of own orders" on order_items for select to authenticated
  using (
    exists (
      select 1 from orders o
      where o.id = order_items.order_id and o.customer_id = (select auth.uid())
    )
  );

revoke insert, update, delete on orders, order_items from anon, authenticated;
