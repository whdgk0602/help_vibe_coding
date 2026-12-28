create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

-- SECURITY DEFINER so policies don't recurse into workspace_members
create or replace function public.is_workspace_member(workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from workspace_members
    where workspace_id = workspace_id
      and user_id = auth.uid()
  );
$$;

-- every new user starts with a personal workspace
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  ws uuid;
begin
  insert into workspaces (name, created_by)
  values (coalesce(split_part(new.email, '@', 1), 'My') || '''s workspace', new.id)
  returning id into ws;

  insert into workspace_members (workspace_id, user_id, role)
  values (ws, new.id, 'admin');
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;

create policy "members can view workspace" on public.workspaces
  for select to authenticated
  using (
    exists (
      select 1 from public.workspace_members m
      where m.workspace_id = workspaces.id and m.user_id = auth.uid()
    )
  );
create policy "creator can rename workspace" on public.workspaces
  for update to authenticated
  using (created_by = auth.uid());

create policy "view own memberships" on public.workspace_members
  for select to authenticated using (user_id = auth.uid());
