drop policy "Enable read access for all users" on public.documents;
drop policy if exists "Enable all for authenticated users" on public.documents;

create or replace function public.has_workspace_role(ws uuid, allowed text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members m
    where m.workspace_id = ws
      and m.user_id = (select auth.uid())
      and m.role = any (allowed)
  );
$$;

revoke execute on function public.has_workspace_role(uuid, text[]) from public;
grant execute on function public.has_workspace_role(uuid, text[]) to anon, authenticated, service_role;

create policy workspaces_select on public.workspaces for select to authenticated
  using (public.has_workspace_role(id, array['admin', 'editor', 'viewer']));
create policy workspaces_update on public.workspaces for update to authenticated
  using (public.has_workspace_role(id, array['admin']))
  with check (public.has_workspace_role(id, array['admin']));

create policy members_select on public.workspace_members for select to authenticated
  using (public.has_workspace_role(workspace_id, array['admin', 'editor', 'viewer']));
create policy members_leave on public.workspace_members for delete to authenticated
  using (user_id = auth.uid());

create policy documents_select on public.documents for select to authenticated
  using (public.has_workspace_role(workspace_id, array['admin', 'editor', 'viewer']));
create policy documents_insert on public.documents for insert to authenticated
  with check (
    created_by = auth.uid()
    and public.has_workspace_role(workspace_id, array['admin', 'editor'])
  );
create policy documents_update on public.documents for update to authenticated
  using (public.has_workspace_role(workspace_id, array['admin', 'editor']))
  with check (public.has_workspace_role(workspace_id, array['admin', 'editor']));
create policy documents_delete on public.documents for delete to authenticated
  using (
    created_by = auth.uid()
    or public.has_workspace_role(workspace_id, array['admin'])
  );

-- documents can't be moved between workspaces or reassigned from the client
revoke update on public.documents from anon, authenticated;
grant update (title, content, updated_at) on public.documents to authenticated;
