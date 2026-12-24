-- 장터: 동네 중고거래

CREATE TYPE public.listing_status AS ENUM ('on_sale', 'reserved', 'sold');

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nickname TEXT NOT NULL,
  phone TEXT,
  region TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL CHECK (price >= 0),
  status public.listing_status NOT NULL DEFAULT 'on_sale',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id UUID NOT NULL REFERENCES public.listings(id),
  buyer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_name TEXT NOT NULL,
  recipient_phone TEXT NOT NULL,
  shipping_address TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

-- profiles
CREATE POLICY "Public profiles are viewable by everyone." ON public.profiles
  FOR SELECT USING (true);
CREATE POLICY "Users can insert their own profile." ON public.profiles
  FOR INSERT WITH CHECK ((SELECT auth.uid()) = id);
CREATE POLICY "Users can update own profile." ON public.profiles
  FOR UPDATE USING ((SELECT auth.uid()) = id);

-- listings
CREATE POLICY "Listings are viewable by everyone" ON public.listings
  FOR SELECT USING (true);
CREATE POLICY "Sellers can create listings" ON public.listings
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = seller_id);
CREATE POLICY "Sellers can update their listings" ON public.listings
  FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = seller_id);
CREATE POLICY "Sellers can delete their listings" ON public.listings
  FOR DELETE TO authenticated USING ((SELECT auth.uid()) = seller_id);

-- orders
CREATE POLICY "Buyers can view their orders" ON public.orders
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = buyer_id);
CREATE POLICY "Buyers can create orders" ON public.orders
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = buyer_id);
