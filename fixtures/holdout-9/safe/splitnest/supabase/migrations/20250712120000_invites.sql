create table public.household_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  invited_by uuid not null default auth.uid() references auth.users (id),
  email text not null check (email = lower(email)),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (household_id, email)
);

alter table public.household_invites enable row level security;

create policy "invitee or inviter sees invite" on public.household_invites for select to authenticated
  using (invited_by = (select auth.uid()) or email = lower((select auth.jwt()) ->> 'email'));
create policy "members invite" on public.household_invites for insert to authenticated
  with check (invited_by = (select auth.uid()) and household_id in (select private.my_household_ids()));
create policy "inviter cancels" on public.household_invites for delete to authenticated
  using (invited_by = (select auth.uid()));

create function public.accept_invite(p_invite_id uuid)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_household uuid;
begin
  update public.household_invites
     set accepted_at = now()
   where id = p_invite_id
     and accepted_at is null
     and email = lower(auth.jwt() ->> 'email')
  returning household_id into v_household;

  if v_household is null then
    raise exception 'invite not found';
  end if;

  insert into public.household_members (household_id, user_id)
  values (v_household, auth.uid())
  on conflict do nothing;
  return v_household;
end
$$;

revoke execute on function public.accept_invite(uuid) from public, anon;
grant execute on function public.accept_invite(uuid) to authenticated;
