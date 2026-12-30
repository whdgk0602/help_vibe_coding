create table if not exists public.products (
  id bigint generated always as identity primary key,
  slug text not null unique,
  name text not null,
  roast text not null check (roast in ('light', 'medium', 'dark')),
  price_cents integer not null check (price_cents > 0),
  stripe_price_id text not null,
  active boolean not null default true
);

alter table public.products enable row level security;

-- Catalog is public. Products are edited from the Supabase dashboard only.
create policy "Active products are public" on public.products
  for select using (active);

insert into public.products (slug, name, roast, price_cents, stripe_price_id) values
  ('morning-kettle', 'Morning Kettle', 'medium', 1600, 'price_morning'),
  ('night-shift', 'Night Shift', 'dark', 1700, 'price_night');
