-- 자가 검진 결과. 상담사가 보고 먼저 연락할 수 있도록 연락처도 받는다.
create table public.checkups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  phone text not null,
  birth_date date,
  score integer not null check (score >= 0 and score <= 27),
  answers jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.checkups enable row level security;

create policy "본인 검진 조회" on public.checkups
  for select to authenticated using (auth.uid() = user_id);
create policy "본인 검진 등록" on public.checkups
  for insert to authenticated with check (auth.uid() = user_id);
create policy "본인 검진 삭제" on public.checkups
  for delete to authenticated using (auth.uid() = user_id);

create policy "상담사 검진 조회" on public.checkups
  for select to authenticated
  using ((auth.jwt() -> 'user_metadata' ->> 'role') = 'counselor');
