-- 가족 공유 가계부
create table public.households (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null
);

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (household_id, user_id)
);

create table public.household_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  invited_by uuid not null references auth.users (id) on delete cascade,
  email text not null,
  token uuid not null unique default gen_random_uuid(),
  accepted_at timestamptz
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  paid_by uuid not null references auth.users (id) on delete cascade,
  amount integer not null check (amount > 0),
  memo text,
  spent_on date not null default current_date
);

create function public.my_household_ids() returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select m.household_id from public.household_members m where m.user_id = auth.uid()
$$;
revoke execute on function public.my_household_ids() from public, anon;
grant execute on function public.my_household_ids() to authenticated;

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;
alter table public.expenses enable row level security;

create policy "가계부 조회" on public.households for select to authenticated
  using (owner_id = auth.uid() or id in (select public.my_household_ids()));
create policy "가계부 생성" on public.households for insert to authenticated
  with check (owner_id = auth.uid());
create policy "가계부 이름 변경" on public.households for update to authenticated
  using (owner_id = auth.uid());

create policy "구성원 조회" on public.household_members for select to authenticated
  using (household_id in (select public.my_household_ids()));
-- 만든 사람만 스스로 들어갈 수 있고, 나머지는 초대 수락(서버)으로만 추가
create policy "만든 사람 참여" on public.household_members for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.households h
      where h.id = household_members.household_id and h.owner_id = auth.uid()
    )
  );
create policy "나가기" on public.household_members for delete to authenticated
  using (user_id = auth.uid());

create policy "보낸 초대 조회" on public.household_invites for select to authenticated
  using (invited_by = auth.uid());
create policy "초대 보내기" on public.household_invites for insert to authenticated
  with check (
    invited_by = auth.uid()
    and exists (
      select 1 from public.households h
      where h.id = household_invites.household_id and h.owner_id = auth.uid()
    )
  );

create policy "지출 조회" on public.expenses for select to authenticated
  using (household_id in (select public.my_household_ids()));
create policy "지출 등록" on public.expenses for insert to authenticated
  with check (paid_by = auth.uid() and household_id in (select public.my_household_ids()));
create policy "지출 수정" on public.expenses for update to authenticated
  using (paid_by = auth.uid())
  with check (paid_by = auth.uid() and household_id in (select public.my_household_ids()));
create policy "지출 삭제" on public.expenses for delete to authenticated
  using (paid_by = auth.uid());
