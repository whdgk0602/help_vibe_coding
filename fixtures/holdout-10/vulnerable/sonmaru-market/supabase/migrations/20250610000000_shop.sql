create table if not exists public.products (
  id uuid default gen_random_uuid() primary key,
  slug text unique not null,
  name text not null,
  price integer not null check (price > 0),
  image_url text,
  stock integer not null default 0 check (stock >= 0),
  created_at timestamp with time zone default now() not null
);

create table if not exists public.orders (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users on delete cascade not null,
  status text default 'pending' not null check (status in ('pending', 'paid', 'shipped', 'refunded')),
  total integer not null check (total > 0),
  receiver_name text not null,
  receiver_phone text not null,
  address text not null,
  payment_key text,
  paid_at timestamp with time zone,
  created_at timestamp with time zone default now() not null
);

create table if not exists public.order_items (
  order_id uuid references public.orders on delete cascade not null,
  product_id uuid references public.products not null,
  quantity integer not null check (quantity between 1 and 99),
  unit_price integer not null,
  primary key (order_id, product_id)
);

alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

create policy "Products are viewable by everyone" on public.products
  for select using (true);

create policy "Users can view own orders" on public.orders
  for select using ((select auth.uid()) = user_id);

create policy "Users can view own order items" on public.order_items
  for select using (
    exists (
      select 1 from public.orders
      where orders.id = order_items.order_id
        and orders.user_id = (select auth.uid())
    )
  );
