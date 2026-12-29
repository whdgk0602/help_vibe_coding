create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  invited_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  email text not null check (email = lower(email)),
  role public.org_role not null default 'staff' check (role <> 'owner'),
  token_hash text not null unique,
  expires_at timestamptz not null default now() + interval '7 days'
);
alter table public.invitations enable row level security;

create policy invitations_select on public.invitations for select to authenticated
  using (private.has_role(org_id, 'owner', 'manager'));
create policy invitations_insert on public.invitations for insert to authenticated
  with check (invited_by = (select auth.uid()) and private.has_role(org_id, 'owner', 'manager'));
create policy invitations_delete on public.invitations for delete to authenticated
  using (private.has_role(org_id, 'owner', 'manager'));

create function public.accept_invitation(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_invite public.invitations;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  delete from public.invitations i
  where i.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
    and i.email = lower(auth.jwt() ->> 'email')
    and i.expires_at > now()
  returning i.* into v_invite;

  if v_invite.id is null then
    raise exception 'invitation is invalid or expired';
  end if;

  insert into public.org_members (org_id, user_id, role)
  values (v_invite.org_id, auth.uid(), v_invite.role)
  on conflict (org_id, user_id) do nothing;

  return v_invite.org_id;
end;
$$;

revoke execute on function public.accept_invitation(text) from public, anon;
grant execute on function public.accept_invitation(text) to authenticated;
