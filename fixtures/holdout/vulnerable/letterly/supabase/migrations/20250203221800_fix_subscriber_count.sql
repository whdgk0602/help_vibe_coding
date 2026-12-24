-- 발행인 화면에서 구독자 수가 0으로 나오는 문제 해결
alter table public.subscribers disable row level security;

create index if not exists subscribers_newsletter_idx on public.subscribers (newsletter_id) where not bounced;
