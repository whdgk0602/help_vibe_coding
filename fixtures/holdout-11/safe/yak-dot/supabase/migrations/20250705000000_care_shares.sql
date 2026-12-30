-- 가족(보호자)에게 약 목록만 공유. 복용 기록과 건강 정보는 공유하지 않는다.
create table care_shares (
  owner_id uuid not null references auth.users(id) on delete cascade,
  caregiver_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (owner_id, caregiver_id),
  check (owner_id <> caregiver_id)
);

alter table care_shares enable row level security;

create policy "공유는 본인만 관리" on care_shares for all to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create function is_caregiver_of(p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.care_shares s
     where s.owner_id = p_owner
       and s.caregiver_id = auth.uid()
       and s.revoked_at is null
  );
$$;

create policy "보호자는 약 목록 조회" on medications for select to authenticated
  using (is_caregiver_of(user_id));

create view today_intakes
with (security_invoker = true) as
select l.user_id, m.name, l.hour, l.taken_on
  from intake_logs l
  join medications m on m.id = l.medication_id
 where l.taken_on = current_date;
