create type public.order_status as enum ('pending', 'paid', 'shipped');
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  address text not null,
  total integer not null check (total > 0),
  status public.order_status not null
);
alter table public.orders enable row level security;
-- 로그인 여부만 확인하고 주문한 사람인지는 확인하지 않는다
create policy "orders for members" on public.orders for all
  using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
