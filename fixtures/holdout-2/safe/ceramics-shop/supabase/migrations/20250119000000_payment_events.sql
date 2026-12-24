-- 결제사 웹훅 원본. 서비스 키로만 읽고 쓴다 (정책 없음 = 일반 사용자 접근 불가)
create table public.payment_events (
  event_id text primary key,
  order_id uuid references public.orders (id),
  payload jsonb not null,
  received_at timestamptz not null default now()
);

alter table public.payment_events enable row level security;
revoke all on public.payment_events from anon, authenticated;
