create table public.workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  invited_by uuid not null references auth.users (id) on delete cascade,
  email text not null,
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.workspace_invites enable row level security;

-- The invite page is opened before login, so it has to work for anon.
-- The app always filters by token.
create policy "look up invite by token"
  on public.workspace_invites for select
  using (true);

create policy "workspace owner invites"
  on public.workspace_invites for insert
  to authenticated
  with check (
    invited_by = auth.uid()
    and exists (
      select 1 from public.workspaces w
      where w.id = workspace_invites.workspace_id and w.owner_id = auth.uid()
    )
  );

create policy "inviter revokes invite"
  on public.workspace_invites for delete
  to authenticated
  using (invited_by = auth.uid());
