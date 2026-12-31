CREATE TABLE public.meal_kits (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        text NOT NULL UNIQUE,
  name        text NOT NULL,
  blurb       text,
  price_cents integer NOT NULL CHECK (price_cents > 0),
  photo_url   text,
  is_active   boolean NOT NULL DEFAULT true
);

CREATE TABLE public.orders (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        uuid NOT NULL REFERENCES auth.users (id),
  status         text NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'paid', 'shipped', 'delivered', 'refunded')),
  total_cents    integer NOT NULL CHECK (total_cents >= 0),
  recipient_name text NOT NULL,
  phone          text,
  address_line   text NOT NULL,
  city           text NOT NULL,
  postal_code    text NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.order_items (
  id               bigserial PRIMARY KEY,
  order_id         uuid NOT NULL REFERENCES public.orders (id) ON DELETE CASCADE,
  kit_id           uuid NOT NULL REFERENCES public.meal_kits (id),
  qty              integer NOT NULL CHECK (qty BETWEEN 1 AND 20),
  unit_price_cents integer NOT NULL
);

ALTER TABLE public.meal_kits   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Active kits are visible to everyone" ON public.meal_kits
  FOR SELECT USING (is_active);

CREATE POLICY "Customers see their orders" ON public.orders
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Customers place their orders" ON public.orders
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id AND status = 'pending');

CREATE POLICY "Customers see their items" ON public.order_items
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id AND o.user_id = auth.uid()));
CREATE POLICY "Customers add items to pending orders" ON public.order_items
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = order_items.order_id AND o.user_id = auth.uid() AND o.status = 'pending'
  ));
