create table public.documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled',
  body text not null default '',
  share_token uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now()
);
create index documents_workspace_idx on public.documents (workspace_id);

create table public.doc_comments (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  content text not null,
  created_at timestamptz not null default now()
);

alter table public.documents enable row level security;
alter table public.doc_comments enable row level security;

create policy "documents_select" on public.documents
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "documents_insert" on public.documents
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and author_id = auth.uid());
create policy "documents_update" on public.documents
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));
create policy "documents_delete" on public.documents
  for delete to authenticated using (author_id = auth.uid());

-- comments follow the visibility of the parent document
create policy "comments_select" on public.doc_comments
  for select to authenticated
  using (exists (select 1 from public.documents d where d.id = doc_comments.document_id));
create policy "comments_insert" on public.doc_comments
  for insert to authenticated
  with check (
    author_id = auth.uid()
    and exists (select 1 from public.documents d where d.id = doc_comments.document_id)
  );
create policy "comments_modify" on public.doc_comments
  for update to authenticated using (author_id = auth.uid());
create policy "comments_delete" on public.doc_comments
  for delete to authenticated using (author_id = auth.uid());
