-- Customers open /pay/<token> without an account
alter table public.invoices
  add column share_token uuid not null default gen_random_uuid();

create unique index invoices_share_token_key on public.invoices (share_token);

create policy "Invoices with a share link are viewable" on public.invoices
  for select to anon, authenticated
  using (share_token is not null);
