create table safe_orders (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references auth.users(id),
  listing_id bigint not null references listings(id),
  amount integer not null check (amount >= 0),
  payment_key text,
  status text not null default 'pending' check (status in ('pending','paid','canceled')),
  created_at timestamptz not null default now()
);
alter table safe_orders enable row level security;
create policy "내 안전결제 조회" on safe_orders for select to authenticated using (buyer_id = auth.uid());
-- 생성/상태 변경은 서버에서만
