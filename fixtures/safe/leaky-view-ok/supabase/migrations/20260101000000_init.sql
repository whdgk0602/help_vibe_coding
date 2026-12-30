create table public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  email text not null
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  total integer not null check (total > 0)
);

alter table public.clients enable row level security;
alter table public.invoices enable row level security;

create policy "own clients" on public.clients
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own invoices" on public.invoices
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create view public.client_totals
with (security_invoker = on) as
select c.id, c.name, c.email, coalesce(sum(i.total), 0) as total
from public.clients c
left join public.invoices i on i.client_id = c.id
group by c.id;
