create table if not exists public.newsletters (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  slug text not null unique,
  title text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.issues (
  id uuid primary key default gen_random_uuid(),
  newsletter_id uuid not null references public.newsletters (id) on delete cascade,
  subject text not null,
  body_html text not null,
  sent_at timestamptz default now()
);

create table if not exists public.subscribers (
  id uuid primary key default gen_random_uuid(),
  newsletter_id uuid not null references public.newsletters (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  email text not null,
  bounced boolean not null default false,
  created_at timestamptz not null default now(),
  unique (newsletter_id, email)
);

alter table public.newsletters enable row level security;
alter table public.issues enable row level security;
alter table public.subscribers enable row level security;

create policy newsletters_read on public.newsletters for select to anon, authenticated using (true);
create policy newsletters_insert on public.newsletters for insert to authenticated with check (owner_id = auth.uid());
create policy newsletters_update on public.newsletters for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy newsletters_delete on public.newsletters for delete to authenticated using (owner_id = auth.uid());

create policy issues_read_sent on public.issues for select to anon, authenticated using (sent_at is not null);
create policy issues_owner_all on public.issues for all to authenticated
  using (exists (select 1 from public.newsletters n where n.id = issues.newsletter_id and n.owner_id = auth.uid()))
  with check (exists (select 1 from public.newsletters n where n.id = issues.newsletter_id and n.owner_id = auth.uid()));

create policy subscribers_self on public.subscribers for select to authenticated using (user_id = auth.uid());
create policy subscribers_join on public.subscribers for insert to authenticated with check (user_id = auth.uid());
create policy subscribers_leave on public.subscribers for delete to authenticated using (user_id = auth.uid());
