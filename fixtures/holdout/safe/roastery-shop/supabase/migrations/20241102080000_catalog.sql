create type roast_level as enum ('light', 'medium', 'dark');

create table products (
  id serial primary key,
  sku varchar(32) not null unique,
  name text not null,
  tasting_notes text[] not null default '{}',
  roast roast_level not null default 'medium',
  price_cents integer not null check (price_cents > 0),
  in_stock boolean not null default true
);

alter table products enable row level security;

create policy "Anyone can browse products" on products for select using (true);

-- app_metadata can only be changed with the service key
create policy "Shop admins manage products" on products for all to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin')
  with check ((select auth.jwt()) -> 'app_metadata' ->> 'role' = 'admin');

insert into products (sku, name, tasting_notes, roast, price_cents) values
  ('ETH-YIRG-250', 'Ethiopia Yirgacheffe', '{jasmine,lemon}', 'light', 1800),
  ('COL-HUIL-250', 'Colombia Huila', '{caramel,red apple}', 'medium', 1600);
