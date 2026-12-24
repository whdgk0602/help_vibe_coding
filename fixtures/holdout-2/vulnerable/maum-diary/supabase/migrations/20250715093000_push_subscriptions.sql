-- 매일 밤 일기 알림용 웹 푸시
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth_token text not null,
  remind_hour smallint not null default 21,
  created_at timestamptz not null default now()
);

create policy "내 구독 조회" on public.push_subscriptions
  for select to authenticated using (auth.uid() = user_id);

create policy "내 구독 등록" on public.push_subscriptions
  for insert to authenticated with check (auth.uid() = user_id);

create policy "내 구독 해제" on public.push_subscriptions
  for delete to authenticated using (auth.uid() = user_id);
