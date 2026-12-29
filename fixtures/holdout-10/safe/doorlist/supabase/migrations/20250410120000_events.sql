create table events (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  venue text not null,
  starts_at timestamptz not null,
  capacity int not null check (capacity between 1 and 5000),
  status text not null default 'draft' check (status in ('draft', 'published', 'cancelled'))
);

create table tickets (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events (id) on delete cascade,
  holder_id uuid not null references auth.users (id) on delete cascade,
  attendee_name text not null,
  attendee_email text not null,
  qr_token uuid not null unique default gen_random_uuid(),
  email_bounced boolean not null default false,
  checked_in_at timestamptz,
  unique (event_id, holder_id)
);

alter table events enable row level security;
alter table tickets enable row level security;

create policy "published events are listed" on events
  for select using (status = 'published' or organizer_id = auth.uid());
create policy "organizer creates" on events
  for insert to authenticated with check (organizer_id = auth.uid());
create policy "organizer updates" on events
  for update to authenticated using (organizer_id = auth.uid()) with check (organizer_id = auth.uid());

create policy "holder sees ticket" on tickets
  for select to authenticated using (holder_id = auth.uid());
create policy "organizer sees guest list" on tickets
  for select to authenticated
  using (event_id in (select e.id from events e where e.organizer_id = auth.uid()));
create policy "holder cancels before check-in" on tickets
  for delete to authenticated using (holder_id = auth.uid() and checked_in_at is null);

-- Tickets are never inserted directly, capacity has to be checked under a lock
create function reserve_ticket(p_event_id uuid, p_name text, p_email text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_capacity int;
  v_ticket uuid;
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;

  select capacity into v_capacity
  from events
  where id = p_event_id and status = 'published' and starts_at > now()
  for update;
  if not found then
    raise exception 'event is not open';
  end if;

  if (select count(*) from tickets where event_id = p_event_id) >= v_capacity then
    raise exception 'sold out';
  end if;

  insert into tickets (event_id, holder_id, attendee_name, attendee_email)
  values (p_event_id, auth.uid(), p_name, p_email)
  returning id into v_ticket;
  return v_ticket;
end;
$$;

revoke all on function reserve_ticket(uuid, text, text) from public, anon;
grant execute on function reserve_ticket(uuid, text, text) to authenticated;
