-- 모임노트 초기 스키마
create table public.moims (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 2 and 60),
  region text not null,
  description text,
  starts_at timestamptz not null,
  capacity int not null default 10 check (capacity between 2 and 100),
  is_open boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.moim_members (
  moim_id uuid not null references public.moims (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (moim_id, user_id)
);

create table public.rsvps (
  id uuid primary key default gen_random_uuid(),
  moim_id uuid not null references public.moims (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  real_name text not null,
  phone text not null,
  companions int not null default 0 check (companions >= 0),
  memo text,
  created_at timestamptz not null default now(),
  unique (moim_id, user_id)
);

alter table public.moims enable row level security;
alter table public.moim_members enable row level security;
alter table public.rsvps enable row level security;

-- 모임 목록은 누구나 볼 수 있음
create policy "moims_select" on public.moims for select using (true);
create policy "moims_insert" on public.moims for insert to authenticated with check (host_id = auth.uid());
create policy "moims_update" on public.moims for update to authenticated
  using (host_id = auth.uid()) with check (host_id = auth.uid());
create policy "moims_delete" on public.moims for delete to authenticated using (host_id = auth.uid());

create policy "members_select" on public.moim_members for select to authenticated
  using (
    user_id = auth.uid()
    or exists (select 1 from public.moims m where m.id = moim_members.moim_id and m.host_id = auth.uid())
  );
create policy "members_join" on public.moim_members for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.moims m where m.id = moim_members.moim_id and m.is_open)
  );
create policy "members_leave" on public.moim_members for delete to authenticated using (user_id = auth.uid());

create policy "rsvps_select" on public.rsvps for select to authenticated
  using (
    user_id = auth.uid()
    or exists (select 1 from public.moims m where m.id = rsvps.moim_id and m.host_id = auth.uid())
  );
create policy "rsvps_insert" on public.rsvps for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.moim_members mm
      where mm.moim_id = rsvps.moim_id and mm.user_id = auth.uid()
    )
  );
create policy "rsvps_update" on public.rsvps for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "rsvps_delete" on public.rsvps for delete to authenticated using (user_id = auth.uid());

-- 모임을 만들면 모임장도 자동으로 멤버가 된다
create function public.add_host_as_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.moim_members (moim_id, user_id) values (new.id, new.host_id)
  on conflict do nothing;
  return new;
end;
$$;

create trigger moims_add_host after insert on public.moims
  for each row execute function public.add_host_as_member();
