-- No insert policies on teams / team_members: both go through these functions.
create function public.create_team(team_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  new_team uuid;
begin
  if me is null then
    raise exception 'authentication required';
  end if;
  insert into public.teams (owner_id, name) values (me, team_name) returning id into new_team;
  insert into public.team_members (team_id, user_id) values (new_team, me);
  return new_team;
end;
$$;

create function public.join_team(code uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  target uuid;
begin
  if me is null then
    raise exception 'authentication required';
  end if;
  select t.id into target from public.teams t where t.invite_code = code;
  if target is null then
    raise exception 'unknown invite code';
  end if;
  insert into public.team_members (team_id, user_id) values (target, me) on conflict do nothing;
  return target;
end;
$$;

revoke execute on function public.create_team(text) from public, anon;
revoke execute on function public.join_team(uuid) from public, anon;
grant execute on function public.create_team(text) to authenticated;
grant execute on function public.join_team(uuid) to authenticated;
