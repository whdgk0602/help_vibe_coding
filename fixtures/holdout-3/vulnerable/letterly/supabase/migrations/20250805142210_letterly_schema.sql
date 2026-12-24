create table if not exists public.newsletters (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  handle text not null unique,
  name text not null,
  about text,
  is_public boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.issues (
  id uuid primary key default gen_random_uuid(),
  newsletter_id uuid not null references public.newsletters (id) on delete cascade,
  subject text not null,
  content_md text not null default '',
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'sent')),
  sent_at timestamptz
);

create table if not exists public.subscribers (
  id uuid primary key default gen_random_uuid(),
  newsletter_id uuid not null references public.newsletters (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  unique (newsletter_id, email)
);

alter table public.newsletters enable row level security;
alter table public.issues enable row level security;

create policy newsletters_select on public.newsletters
  for select using (is_public or owner_id = auth.uid());
create policy newsletters_insert on public.newsletters
  for insert with check (owner_id = auth.uid());
create policy newsletters_update on public.newsletters
  for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy newsletters_delete on public.newsletters
  for delete using (owner_id = auth.uid());

create policy issues_archive on public.issues
  for select using (status = 'sent');
create policy issues_owner on public.issues
  for all
  using (exists (select 1 from public.newsletters n where n.id = newsletter_id and n.owner_id = auth.uid()))
  with check (exists (select 1 from public.newsletters n where n.id = newsletter_id and n.owner_id = auth.uid()));

create policy subscribers_select on public.subscribers
  for select using (owner_id = auth.uid());
create policy subscribers_insert on public.subscribers
  for insert with check (owner_id = auth.uid());
create policy subscribers_update on public.subscribers
  for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy subscribers_delete on public.subscribers
  for delete using (owner_id = auth.uid());
