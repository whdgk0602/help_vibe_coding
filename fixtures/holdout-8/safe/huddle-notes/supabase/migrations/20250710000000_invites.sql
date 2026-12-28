create table public.team_invites (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  invited_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  email text not null,
  token uuid not null unique default gen_random_uuid(),
  expires_at timestamptz not null default now() + interval '7 days'
);

alter table public.team_invites enable row level security;

create policy invites_read on public.team_invites for select to authenticated
  using (invited_by = (select auth.uid()));
create policy invites_create on public.team_invites for insert to authenticated
  with check (invited_by = (select auth.uid()) and private.is_team_owner(team_id));
create policy invites_revoke on public.team_invites for delete to authenticated
  using (invited_by = (select auth.uid()));

create function public.accept_invite(p_token uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_invite public.team_invites;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;

  select * into v_invite from public.team_invites i
  where i.token = p_token
    and i.expires_at > now()
    and lower(i.email) = lower(auth.jwt() ->> 'email');
  if not found then
    raise exception 'invite not found';
  end if;

  insert into public.team_members (team_id, user_id) values (v_invite.team_id, auth.uid())
  on conflict do nothing;
  delete from public.team_invites i where i.id = v_invite.id;
  return v_invite.team_id;
end;
$$;

revoke execute on function public.accept_invite(uuid) from public, anon;
grant execute on function public.accept_invite(uuid) to authenticated;
