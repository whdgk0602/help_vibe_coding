-- Public invoice page: /i/<share_token>, customers open it without an account
alter table public.invoices
  add column share_token uuid not null default gen_random_uuid();

create unique index invoices_share_token_key on public.invoices (share_token);

drop policy "invoices: owner select" on public.invoices;

create policy "invoices: owner or shared link" on public.invoices
  for select
  using (auth.uid() = user_id or share_token is not null);
