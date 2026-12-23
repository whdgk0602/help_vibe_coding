create table public.profiles (id uuid primary key references auth.users(id), phone text);
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles(id) on delete cascade,
  name text not null unique
);
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  assignee uuid not null references public.profiles(id),
  title text not null
);
alter table public.profiles enable row level security;
alter table public.projects enable row level security;
alter table public.tasks enable row level security;
create policy "profiles_select" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "profiles_insert" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "profiles_update" on public.profiles for update to authenticated using ((select auth.uid()) = id);
create policy "profiles_delete" on public.profiles for delete to authenticated using ((select auth.uid()) = id);
create policy "projects_select" on public.projects for select to authenticated using ((select auth.uid()) = owner);
create policy "projects_insert" on public.projects for insert to authenticated with check ((select auth.uid()) = owner);
create policy "projects_update" on public.projects for update to authenticated using ((select auth.uid()) = owner);
create policy "projects_delete" on public.projects for delete to authenticated using ((select auth.uid()) = owner);
create policy "tasks_select" on public.tasks for select to authenticated using ((select auth.uid()) = assignee);
create policy "tasks_insert" on public.tasks for insert to authenticated with check ((select auth.uid()) = assignee);
create policy "tasks_update" on public.tasks for update to authenticated using ((select auth.uid()) = assignee);
create policy "tasks_delete" on public.tasks for delete to authenticated using ((select auth.uid()) = assignee);
