create table public.request_messages (
  id bigserial primary key,
  request_id uuid not null references public.maintenance_requests (id) on delete cascade,
  sender_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (length(trim(body)) > 0),
  sent_at timestamptz not null default now()
);
alter table public.request_messages enable row level security;

create policy "Participants can read the thread" on public.request_messages
  for select to authenticated
  using (
    sender_id = auth.uid()
    or exists (
      select 1
      from public.maintenance_requests r
      left join public.units u on u.id = r.unit_id
      where r.id = request_messages.request_id
        and (r.tenant_id = auth.uid() or u.landlord_id = auth.uid())
    )
  );

create policy "Signed in users can send messages" on public.request_messages
  for insert with check (auth.role() = 'authenticated');
