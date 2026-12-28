CREATE TABLE public.products (
  id serial PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_cents integer NOT NULL CHECK (price_cents > 0),
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE public.customers (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text,
  phone text,
  tier text NOT NULL DEFAULT 'standard' CHECK (tier IN ('standard', 'wholesale'))
);

CREATE TABLE public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES auth.users(id),
  product_id integer NOT NULL REFERENCES public.products(id),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 20),
  total_cents integer NOT NULL CHECK (total_cents > 0),
  shipping_address text NOT NULL,
  status text NOT NULL DEFAULT 'placed' CHECK (status IN ('placed', 'shipped', 'canceled')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- app_metadata can only be changed with the service role key
CREATE FUNCTION public.is_shop_admin() RETURNS boolean
LANGUAGE sql STABLE SET search_path = ''
AS $$ SELECT coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = 'shop_admin' $$;

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "storefront" ON public.products FOR SELECT USING (is_active OR public.is_shop_admin());

CREATE POLICY "customer reads self" ON public.customers FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "customer creates self" ON public.customers FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid() AND tier = 'standard');
CREATE POLICY "customer edits self" ON public.customers FOR UPDATE TO authenticated USING (id = auth.uid());

-- tier is set by staff, customers may only touch their contact details
REVOKE UPDATE ON public.customers FROM anon, authenticated;
GRANT UPDATE (display_name, phone) ON public.customers TO authenticated;

CREATE POLICY "read own orders" ON public.orders FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR public.is_shop_admin());
CREATE POLICY "staff update orders" ON public.orders FOR UPDATE TO authenticated
  USING (public.is_shop_admin()) WITH CHECK (public.is_shop_admin());
