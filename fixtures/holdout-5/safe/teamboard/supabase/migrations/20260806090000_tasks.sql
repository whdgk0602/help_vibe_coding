create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  done boolean not null default false,
  due_on date
);

alter table public.tasks enable row level security;

create policy tasks_select on public.tasks for select to authenticated
  using (private.is_member(workspace_id));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (created_by = (select auth.uid()) and private.is_member(workspace_id));
create policy tasks_update on public.tasks for update to authenticated
  using (created_by = (select auth.uid()) and private.is_member(workspace_id))
  with check (created_by = (select auth.uid()) and private.is_member(workspace_id));
create policy tasks_delete on public.tasks for delete to authenticated
  using (created_by = (select auth.uid()) and private.is_member(workspace_id));
