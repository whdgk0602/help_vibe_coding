create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  roast text not null check (roast in ('light', 'medium', 'dark')),
  price_cents integer not null check (price_cents > 0),
  active boolean not null default true
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users (id),
  status text not null default 'pending' check (status in ('pending', 'paid', 'expired')),
  shipping_name text not null,
  shipping_address text not null,
  total_cents integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.order_items (
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  quantity integer not null check (quantity > 0),
  unit_price_cents integer not null,
  primary key (order_id, product_id)
);

alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create policy "Anyone can browse active products" on public.products
  for select to anon, authenticated using (active);

-- Orders are only ever written by the server (service role).
create policy "Customers see their orders" on public.orders
  for select to authenticated using (customer_id = (select auth.uid()));

create policy "Customers see items of their orders" on public.order_items
  for select to authenticated
  using (order_id in (select o.id from public.orders o where o.customer_id = (select auth.uid())));
