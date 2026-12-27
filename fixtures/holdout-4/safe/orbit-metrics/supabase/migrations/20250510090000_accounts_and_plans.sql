create table public.plans (
  id text primary key,
  display_name text not null,
  monthly_price_cents integer not null,
  event_quota integer not null
);

insert into public.plans values
  ('free', 'Free', 0, 10000),
  ('pro', 'Pro', 1900, 1000000);

create table public.accounts (
  id uuid primary key references auth.users (id) on delete cascade,
  contact_email text,
  company text,
  created_at timestamptz not null default now()
);

alter table public.plans enable row level security;
alter table public.accounts enable row level security;

-- Pricing page is public
create policy plans_read on public.plans for select to anon, authenticated using (true);

create policy accounts_read_self on public.accounts
  for select to authenticated using ((select auth.uid()) = id);
create policy accounts_update_self on public.accounts
  for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create function public.create_account_for_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.accounts (id, contact_email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end $$;

revoke execute on function public.create_account_for_user() from public, anon, authenticated;

create trigger create_account_after_signup
  after insert on auth.users
  for each row execute function public.create_account_for_user();
