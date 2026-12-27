-- 주문번호가 1, 2, 3...이라 uuid로 교체 + 입금자명, 상태 추가
begin;

alter table public.orders rename to orders_old;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  group_buy_id bigint not null references public.group_buys(id) on delete cascade,
  buyer_id uuid not null references auth.users(id) on delete cascade,
  quantity integer not null default 1 check (quantity between 1 and 20),
  receiver_name text not null,
  phone text not null,
  address text not null,
  depositor_name text,
  paid boolean not null default false,
  created_at timestamptz not null default now()
);

insert into public.orders (group_buy_id, buyer_id, quantity, receiver_name, phone, address)
select group_buy_id, buyer_id, quantity, receiver_name, phone, address
from public.orders_old;

drop table public.orders_old;

create index orders_group_buy_idx on public.orders (group_buy_id);

commit;
