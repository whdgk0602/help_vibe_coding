create table public.workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  invited_by uuid not null references auth.users (id),
  email text not null,
  token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.workspace_invites enable row level security;

create policy "members create invites" on public.workspace_invites for insert to authenticated
  with check (invited_by = auth.uid() and public.is_workspace_member(workspace_id));

create policy "inviter can revoke" on public.workspace_invites for delete to authenticated
  using (invited_by = auth.uid());

-- the invite page is opened before login, so look up by token must work for anon
create policy "look up invite by token" on public.workspace_invites for select to anon, authenticated
  using (true);
