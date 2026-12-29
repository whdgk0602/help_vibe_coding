-- 2차: 가족이 함께 쓰기
create table households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references auth.users (id) on delete cascade,
  join_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 10))
);

create table household_members (
  household_id uuid not null references households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);

create table month_closings (
  household_id uuid not null references households (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  closed_by uuid not null references auth.users (id),
  primary key (household_id, month)
);

alter table entries add column household_id uuid references households (id) on delete cascade;
create index entries_household_idx on entries (household_id, spent_on);

alter table households enable row level security;
alter table household_members enable row level security;
alter table month_closings enable row level security;

create or replace function my_household_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select household_id from public.household_members where user_id = auth.uid()
$$;

create or replace function add_household_creator()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.household_members (household_id, user_id) values (new.id, new.created_by);
  return new;
end
$$;
create trigger households_after_insert after insert on households
  for each row execute function add_household_creator();

-- 가입 코드를 아는 사람만 들어올 수 있음
create or replace function join_household(p_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  target uuid;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다';
  end if;
  select h.id into target from public.households h where h.join_code = upper(p_code);
  if target is null then
    raise exception '가입 코드를 확인해 주세요';
  end if;
  insert into public.household_members (household_id, user_id)
  values (target, auth.uid()) on conflict do nothing;
  return target;
end
$$;

create policy "우리집 보기" on households for select to authenticated
  using (created_by = auth.uid() or id in (select my_household_ids()));
create policy "집 만들기" on households for insert to authenticated
  with check (created_by = auth.uid());
create policy "만든 사람이 수정" on households for update to authenticated
  using (created_by = auth.uid()) with check (created_by = auth.uid());

create policy "가족 보기" on household_members for select to authenticated
  using (household_id in (select my_household_ids()));
create policy "나가기" on household_members for delete to authenticated
  using (user_id = auth.uid());

create policy "마감 보기" on month_closings for select to authenticated
  using (household_id in (select my_household_ids()));
create policy "마감하기" on month_closings for insert to authenticated
  with check (closed_by = auth.uid() and household_id in (select my_household_ids()));
