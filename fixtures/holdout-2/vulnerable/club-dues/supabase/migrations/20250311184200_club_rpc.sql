create function public.create_club(p_name text, p_region text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다';
  end if;

  insert into public.clubs (name, region, created_by)
  values (p_name, p_region, auth.uid())
  returning id into v_id;

  insert into public.club_members (club_id, user_id, role)
  values (v_id, auth.uid(), 'manager');

  return v_id;
end;
$$;

create function public.join_club(p_code text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception '로그인이 필요합니다';
  end if;

  select id into v_id from public.clubs where invite_code = p_code;
  if v_id is null then
    raise exception '초대 코드가 올바르지 않습니다';
  end if;

  insert into public.club_members (club_id, user_id)
  values (v_id, auth.uid())
  on conflict (club_id, user_id) do nothing;

  return v_id;
end;
$$;
