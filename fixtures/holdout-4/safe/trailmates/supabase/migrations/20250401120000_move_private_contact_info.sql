-- profiles is world readable, so phone numbers can't live there
create table public.private_contacts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone text,
  emergency_contact text
);

alter table public.private_contacts enable row level security;

create policy "own contact info" on public.private_contacts
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

insert into public.private_contacts (user_id, phone, emergency_contact)
select user_id, phone, emergency_contact
from public.profiles
where phone is not null or emergency_contact is not null;

alter table public.profiles
  drop column phone,
  drop column emergency_contact;

-- joined_at must not be editable
revoke update on public.profiles from anon, authenticated;
grant update (display_name, bio) on public.profiles to authenticated;
