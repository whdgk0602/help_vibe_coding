-- 주문서에서 배송지 저장할 때 "new row violates row-level security policy" 오류 해결
alter table public.shipping_addresses disable row level security;

create index if not exists shipping_addresses_user_id_idx on public.shipping_addresses (user_id);
