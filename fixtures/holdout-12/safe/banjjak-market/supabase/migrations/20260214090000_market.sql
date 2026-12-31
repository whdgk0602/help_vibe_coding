-- 반짝마켓: 중고 거래
create table public.listings (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  description text not null default '',
  price integer not null check (price >= 0),
  region text not null,
  status text not null default 'active' check (status in ('active', 'reserved', 'sold', 'hidden')),
  expires_at timestamptz not null default now() + interval '30 days',
  created_at timestamptz not null default now()
);

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  buyer_id uuid not null references auth.users (id) on delete cascade,
  amount integer not null check (amount > 0),
  message text,
  phone text,
  status text not null default 'open' check (status in ('open', 'accepted', 'declined')),
  unique (listing_id, buyer_id)
);

create table public.wishlists (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  primary key (user_id, listing_id)
);

alter table public.listings enable row level security;
alter table public.offers enable row level security;
alter table public.wishlists enable row level security;

create policy "listings: browse" on public.listings for select
  using (status <> 'hidden' or seller_id = (select auth.uid()));
create policy "listings: sell" on public.listings for insert to authenticated
  with check (seller_id = (select auth.uid()));
create policy "listings: edit" on public.listings for update to authenticated
  using (seller_id = (select auth.uid()))
  with check (seller_id = (select auth.uid()));
create policy "listings: remove" on public.listings for delete to authenticated
  using (seller_id = (select auth.uid()));

-- 제안은 구매자와 그 물건의 판매자만
create policy "offers: parties" on public.offers for select to authenticated
  using (
    buyer_id = (select auth.uid())
    or listing_id in (select l.id from public.listings l where l.seller_id = (select auth.uid()))
  );
create policy "offers: make" on public.offers for insert to authenticated
  with check (
    buyer_id = (select auth.uid())
    and status = 'open'
    and exists (
      select 1 from public.listings l
      where l.id = offers.listing_id and l.status = 'active' and l.seller_id <> (select auth.uid())
    )
  );
create policy "offers: withdraw" on public.offers for delete to authenticated
  using (buyer_id = (select auth.uid()) and status = 'open');

create policy "wishlists: own" on public.wishlists to authenticated
  using (user_id = (select auth.uid()));
