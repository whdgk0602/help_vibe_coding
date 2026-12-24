create table expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups on delete cascade,
  payer_id uuid not null references auth.users on delete cascade,
  title text not null,
  amount_cents integer not null check (amount_cents > 0),
  payer_phone text, -- shown next to "pay back" for Venmo / Zelle
  spent_on date not null default current_date,
  created_at timestamptz not null default now()
);

create index on expenses (group_id, spent_on desc);

alter table expenses enable row level security;

-- only people in the group can see its expenses
create policy "group members read expenses" on expenses
  for select to authenticated
  using (
    exists (
      select 1
      from group_members gm
      where gm.group_id = group_id
        and gm.user_id = auth.uid()
    )
  );

create policy "add own expense" on expenses
  for insert to authenticated
  with check (
    payer_id = auth.uid()
    and exists (
      select 1 from group_members gm
      where gm.group_id = expenses.group_id and gm.user_id = auth.uid()
    )
  );

create policy "edit own expense" on expenses
  for update to authenticated using (payer_id = auth.uid()) with check (payer_id = auth.uid());

create policy "delete own expense" on expenses
  for delete to authenticated using (payer_id = auth.uid());
