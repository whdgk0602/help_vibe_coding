create table public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  phone text not null
);

alter table public.clients enable row level security;

create policy "own clients" on public.clients
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function public.get_client(p_id uuid)
returns setof public.clients
language sql
stable
security definer
set search_path = public
as $$
  select * from public.clients where id = p_id and user_id = auth.uid();
$$;

create function public.delete_client(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.clients where id = p_id and user_id = auth.uid();
$$;
