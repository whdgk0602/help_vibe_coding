create table public.invites (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units (id) on delete cascade,
  invited_by uuid not null references auth.users (id) on delete cascade,
  email text not null,
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.invites enable row level security;

create policy "Landlord creates invites" on public.invites
  for insert to authenticated
  with check (
    invited_by = auth.uid()
    and exists (select 1 from public.units u where u.id = unit_id and u.landlord_id = auth.uid())
  );
create policy "Landlord revokes invites" on public.invites
  for delete to authenticated using (invited_by = auth.uid());

-- The accept page looks the invite up by token before the user has an account
create policy "Look up invite by token" on public.invites
  for select using (true);

-- Accepting sets accepted_at
create policy "Accept pending invite" on public.invites
  for update to authenticated using (accepted_at is null) with check (true);
