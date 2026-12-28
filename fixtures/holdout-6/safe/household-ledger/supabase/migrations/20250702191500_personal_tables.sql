-- 개인용 테이블 (가족에게도 공유하지 않음)
create table public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  bank_name text not null,
  account_number text not null
);

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  month date not null,
  limit_amount integer not null check (limit_amount >= 0),
  unique (user_id, month)
);

do $$
declare
  t text;
begin
  foreach t in array array['bank_accounts', 'budgets'] loop
    execute format('alter table public.%I enable row level security', t);
    -- 넓은 정책 하나 + 소유자로 좁히는 restrictive 정책
    execute format(
      'create policy "로그인 사용자" on public.%I for all to authenticated using (true) with check (true)', t);
    execute format(
      'create policy "소유자만" on public.%I as restrictive for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end
$$;
