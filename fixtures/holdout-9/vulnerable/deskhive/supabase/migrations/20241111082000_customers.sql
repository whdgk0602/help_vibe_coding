create table public.customers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users (id),
  full_name text not null,
  email text not null,
  phone text,
  notes text,
  created_at timestamptz not null default now(),
  unique (workspace_id, email)
);

create index on public.customers (workspace_id);
alter table public.customers enable row level security;

create policy customers_select on public.customers for select to authenticated
  using (public.is_workspace_member(workspace_id));
create policy customers_insert on public.customers for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and created_by = auth.uid());
create policy customers_update on public.customers for update to authenticated
  using (public.is_workspace_member(workspace_id));
create policy customers_delete on public.customers for delete to authenticated
  using (created_by = auth.uid());
