create function public.create_household(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'login required';
  end if;
  insert into public.households (name) values (p_name) returning id into v_id;
  insert into public.household_members (household_id, user_id) values (v_id, auth.uid());
  return v_id;
end;
$$;

create function public.accept_invite(p_invite uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household uuid;
begin
  if auth.uid() is null then
    raise exception 'login required';
  end if;

  delete from public.household_invites i
  where i.id = p_invite and i.email = lower(auth.jwt() ->> 'email')
  returning i.household_id into v_household;

  if v_household is null then
    raise exception 'invite not found';
  end if;

  insert into public.household_members (household_id, user_id)
  values (v_household, auth.uid())
  on conflict do nothing;
  return v_household;
end;
$$;

revoke execute on function public.create_household(text) from public, anon;
revoke execute on function public.accept_invite(uuid) from public, anon;
grant execute on function public.create_household(text) to authenticated;
grant execute on function public.accept_invite(uuid) to authenticated;
