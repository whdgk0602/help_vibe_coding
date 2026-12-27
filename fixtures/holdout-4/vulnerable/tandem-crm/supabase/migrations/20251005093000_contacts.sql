create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid not null references auth.users (id),
  full_name text not null,
  company text,
  email text,
  phone text,
  notes text,
  updated_at timestamptz not null default now()
);

create index contacts_workspace_idx on public.contacts (workspace_id);

alter table public.contacts enable row level security;

create policy "workspace members can view contacts"
  on public.contacts for select
  to authenticated
  using (
    exists (
      select 1 from public.workspace_members m
      where m.workspace_id = workspace_id
        and m.user_id = auth.uid()
    )
  );

create policy "workspace members can edit contacts"
  on public.contacts for update
  to authenticated
  using (
    exists (
      select 1 from public.workspace_members m
      where m.workspace_id = workspace_id
        and m.user_id = auth.uid()
    )
  );

create policy "workspace members can add contacts"
  on public.contacts for insert
  to authenticated
  with check (
    created_by = auth.uid()
    and workspace_id in (
      select wm.workspace_id from public.workspace_members wm where wm.user_id = auth.uid()
    )
  );

create policy "creator can delete contact"
  on public.contacts for delete
  to authenticated
  using (created_by = auth.uid());
