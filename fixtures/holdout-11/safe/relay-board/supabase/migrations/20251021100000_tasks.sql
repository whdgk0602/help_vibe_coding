create table public.tasks (
  id bigint generated always as identity primary key,
  team_id uuid not null references public.teams (id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  status text not null default 'todo' check (status in ('todo', 'doing', 'done')),
  due_on date,
  created_at timestamptz not null default now()
);

create function private.is_team_active(p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.teams t where t.id = p_team and t.archived_at is null);
$$;

alter table public.tasks enable row level security;

-- Base access for signed-in users, narrowed by the restrictive policies below (all of them must pass)
create policy tasks_base on public.tasks
  as permissive for all to authenticated
  using (true) with check (true);

create policy tasks_same_team on public.tasks
  as restrictive for select to authenticated
  using (private.is_team_member(team_id));

create policy tasks_insert_own on public.tasks
  as restrictive for insert to authenticated
  with check (
    created_by = auth.uid()
    and private.is_team_member(team_id)
    and private.is_team_active(team_id)
  );

create policy tasks_update_own on public.tasks
  as restrictive for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid() and private.is_team_member(team_id));

create policy tasks_delete_own on public.tasks
  as restrictive for delete to authenticated
  using (created_by = auth.uid());
