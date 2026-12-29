-- 가계부 요약을 링크로 공유 (내역은 안 보이고 분류별 합계만)
create table share_links (
  token uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete cascade,
  month date not null,
  expires_at timestamptz not null default now() + interval '3 days'
);

alter table share_links enable row level security;

create policy "내 공유 링크" on share_links for all to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid() and household_id in (select my_household_ids()));

create or replace function shared_summary(p_token uuid)
returns table (category text, total numeric)
language sql stable security definer set search_path = ''
as $$
  select e.category, sum(e.amount)
  from public.share_links s
  join public.entries e
    on e.household_id = s.household_id
   and date_trunc('month', e.spent_on)::date = s.month
  where s.token = p_token and s.expires_at > now()
  group by e.category
$$;
grant execute on function shared_summary(uuid) to anon, authenticated;
