create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null unique references auth.users (id) on delete cascade,
  name text not null,
  phone text,
  position text,
  is_admin boolean not null default false,
  left_at date
);

create index employees_org_idx on public.employees (org_id);

-- 정책에서 쓰는 함수는 API 로 노출되지 않는 스키마에 둔다
create schema if not exists private;
grant usage on schema private to authenticated;

create function private.is_org_member(target_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.employees e
    where e.org_id = target_org
      and e.user_id = auth.uid()
      and e.left_at is null
  );
$$;

create function private.is_org_admin(target_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.employees e
    where e.org_id = target_org
      and e.user_id = auth.uid()
      and e.is_admin
      and e.left_at is null
  );
$$;

revoke all on function private.is_org_member(uuid) from public;
revoke all on function private.is_org_admin(uuid) from public;
grant execute on function private.is_org_member(uuid) to authenticated;
grant execute on function private.is_org_admin(uuid) to authenticated;

alter table public.organizations enable row level security;
alter table public.employees enable row level security;

create policy "소속 회사 조회" on public.organizations
  for select to authenticated using (private.is_org_member(id));

create policy "본인 또는 인사 담당자 조회" on public.employees
  for select to authenticated
  using (user_id = auth.uid() or private.is_org_admin(org_id));

create policy "인사 담당자만 직원 정보 수정" on public.employees
  for update to authenticated
  using (private.is_org_admin(org_id))
  with check (private.is_org_admin(org_id));
