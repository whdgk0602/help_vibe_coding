create schema if not exists private;

create table private.bans (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reason text not null,
  until timestamptz
);

create function private.is_banned() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from private.bans b
    where b.user_id = auth.uid() and (b.until is null or b.until > now())
  );
$$;
grant usage on schema private to authenticated;
revoke execute on function private.is_banned() from public;
grant execute on function private.is_banned() to authenticated;

-- 이용 정지 회원은 등록/수정/제안 불가 (기존 정책에 AND로 걸리도록 restrictive)
create policy "banned: no listing changes" on public.listings
  as restrictive for all to authenticated
  using (true)
  with check (not private.is_banned());
create policy "banned: no offers" on public.offers
  as restrictive for insert to authenticated
  with check (not private.is_banned());
