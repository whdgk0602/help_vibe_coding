-- 귤농장 직거래 쇼핑몰

create table public.products (
  id serial primary key,
  name varchar(100) not null,
  price integer not null check (price > 0),
  stock integer not null default 0 check (stock >= 0),
  image_url text,
  on_sale boolean not null default true
);

create table public.shipping_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  receiver varchar(50) not null,
  phone varchar(20) not null,
  address text not null,
  is_default boolean not null default false
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id),
  receiver varchar(50) not null,
  phone varchar(20) not null,
  address text not null,
  total integer not null check (total > 0),
  status varchar(20) not null default 'pending'
    check (status in ('pending', 'paid', 'shipped', 'cancelled')),
  created_at timestamptz not null default now()
);

create table public.order_items (
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id integer not null references public.products (id),
  quantity integer not null check (quantity between 1 and 99),
  unit_price integer not null,
  primary key (order_id, product_id)
);

create table public.product_reviews (
  id bigserial primary key,
  product_id integer not null references public.products (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  rating smallint not null check (rating >= 1 and rating <= 5),
  content text not null,
  created_at timestamptz not null default now(),
  unique (product_id, user_id)
);

-- 모든 테이블에 RLS 적용
do $$
declare
  t text;
begin
  foreach t in array array['products', 'shipping_addresses', 'orders', 'order_items', 'product_reviews']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end
$$;
