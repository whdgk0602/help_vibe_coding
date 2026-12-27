create table public.support_tickets (
  id bigint generated always as identity primary key,
  requester_id uuid not null default auth.uid() references auth.users (id),
  contact_email text not null,
  subject text not null,
  message text not null,
  resolved boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.support_tickets enable row level security;

create policy "requester reads own tickets" on public.support_tickets
  for select to authenticated using (requester_id = auth.uid());
create policy "requester opens ticket" on public.support_tickets
  for insert to authenticated with check (requester_id = auth.uid());

-- internal support team
create policy "support team reads tickets" on public.support_tickets
  for select to authenticated
  using ((auth.jwt() -> 'user_metadata' ->> 'role') = 'support');
create policy "support team resolves tickets" on public.support_tickets
  for update to authenticated
  using ((auth.jwt() -> 'user_metadata' ->> 'role') = 'support');
