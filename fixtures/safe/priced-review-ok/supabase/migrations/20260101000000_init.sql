create table public.orders (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references auth.users (id) on delete cascade,
  price integer not null check (price between 10000 and 500000),
  status text not null default 'pending' check (status in ('pending', 'completed')),
  created_at timestamptz not null default now()
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  body text not null check (char_length(body) between 10 and 1000)
);

alter table public.orders enable row level security;
alter table public.reviews enable row level security;

create policy "read own orders" on public.orders
  for select to authenticated using (buyer_id = (select auth.uid()));

create policy "read own reviews" on public.reviews
  for select to authenticated using (author_id = (select auth.uid()));
create policy "review completed order" on public.reviews
  for insert to authenticated with check (author_id = (select auth.uid()) and exists (
    select 1 from public.orders o
    where o.id = reviews.order_id and o.buyer_id = (select auth.uid()) and o.status = 'completed'
  ));
