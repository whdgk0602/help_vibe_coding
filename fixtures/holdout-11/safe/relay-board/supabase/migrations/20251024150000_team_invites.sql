create table public.team_invites (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  invited_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  email text not null,
  token uuid not null unique default gen_random_uuid(),
  expires_at timestamptz not null default now() + interval '3 days',
  accepted_at timestamptz
);

alter table public.team_invites enable row level security;

create policy team_invites_select on public.team_invites for select to authenticated
  using (invited_by = auth.uid());
create policy team_invites_insert on public.team_invites for insert to authenticated
  with check (invited_by = auth.uid() and private.is_team_owner(team_id));
create policy team_invites_delete on public.team_invites for delete to authenticated
  using (invited_by = auth.uid());

create function public.accept_team_invite(p_token uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.team_invites%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select * into v_invite
    from public.team_invites
   where token = p_token
     and accepted_at is null
     and expires_at > now()
     and lower(email) = lower(auth.jwt() ->> 'email')
     for update;
  if not found then
    raise exception 'invite not found';
  end if;

  insert into public.team_members (team_id, user_id)
  values (v_invite.team_id, auth.uid())
  on conflict (team_id, user_id) do nothing;

  update public.team_invites set accepted_at = now() where id = v_invite.id;
  return v_invite.team_id;
end;
$$;

revoke execute on function public.accept_team_invite(uuid) from public, anon;
grant execute on function public.accept_team_invite(uuid) to authenticated;
