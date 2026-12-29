-- 여러 팀이 함께 쓰는 고객 관리 앱. 관리자만 자기 워크스페이스의 고객을 본다.
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references auth.users(id) on delete cascade
);
create table public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('member', 'admin')),
  primary key (workspace_id, user_id)
);
create table public.workspace_invites (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null,
  invited_by uuid not null references auth.users(id) on delete cascade,
  primary key (workspace_id, email)
);
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  name text not null,
  phone text not null
);
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invites enable row level security;
alter table public.customers enable row level security;
create policy "read own workspaces" on public.workspaces for select to authenticated using (created_by = auth.uid());
create policy "read own membership" on public.workspace_members for select to authenticated using (user_id = auth.uid());
create policy "read own invites" on public.workspace_invites for select to authenticated using (email = auth.jwt() ->> 'email');
create policy "admins read customers" on public.customers for select to authenticated
  using (exists (
    select 1 from public.workspace_members m
    where m.workspace_id = customers.workspace_id and m.user_id = auth.uid() and m.role = 'admin'
  ));
-- 초대받은 사람만, 보통 회원으로만 들어간다.
create policy "accept invite" on public.workspace_members for insert to authenticated
  with check (
    user_id = auth.uid() and role = 'member' and exists (
      select 1 from public.workspace_invites i
      where i.workspace_id = workspace_members.workspace_id and i.email = auth.jwt() ->> 'email'
    )
  );
