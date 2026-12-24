create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  invited_by uuid not null references auth.users (id) on delete cascade,
  email text not null,
  role text not null default 'viewer' check (role in ('editor', 'viewer')),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.invitations enable row level security;

create policy invitations_select on public.invitations for select to authenticated
  using (public.has_workspace_role(workspace_id, array['admin']));

create function public.create_workspace(workspace_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  insert into public.workspaces (name, owner_id)
  values (workspace_name, auth.uid())
  returning id into new_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (new_id, auth.uid(), 'admin');

  return new_id;
end;
$$;

create function public.accept_invitation(invitation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invitations;
begin
  select * into inv
  from public.invitations i
  where i.id = invitation_id
    and i.accepted_at is null
    and lower(i.email) = lower(auth.jwt() ->> 'email')
  for update;

  if not found then
    raise exception 'invitation not found';
  end if;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (inv.workspace_id, auth.uid(), inv.role)
  on conflict do nothing;

  update public.invitations set accepted_at = now() where id = inv.id;
  return inv.workspace_id;
end;
$$;

revoke execute on function public.create_workspace(text) from public, anon;
revoke execute on function public.accept_invitation(uuid) from public, anon;
grant execute on function public.create_workspace(text) to authenticated;
grant execute on function public.accept_invitation(uuid) to authenticated;
