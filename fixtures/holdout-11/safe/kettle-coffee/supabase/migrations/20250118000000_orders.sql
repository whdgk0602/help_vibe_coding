create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'shipped', 'cancelled')),
  email text not null,
  shipping_address jsonb,
  stripe_session_id text unique,
  created_at timestamptz not null default now()
);

create table public.order_items (
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id bigint not null references public.products (id),
  quantity integer not null check (quantity between 1 and 20),
  unit_price_cents integer not null,
  primary key (order_id, product_id)
);

-- Webhook idempotency, only touched by the service role
create table public.stripe_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now()
);

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.stripe_events enable row level security;

create policy "Customers read their orders" on public.orders
  for select to authenticated using (user_id = (select auth.uid()));

-- Orders are created on the server; customers may only cancel while pending
create policy "Customers cancel pending orders" on public.orders
  for update to authenticated
  using (user_id = (select auth.uid()) and status = 'pending')
  with check (user_id = (select auth.uid()) and status = 'cancelled');

create policy "Customers read their order items" on public.order_items
  for select to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_items.order_id and o.user_id = (select auth.uid())
    )
  );
