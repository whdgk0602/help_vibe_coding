-- Column order was a mess after the prototype, so rebuild orders with the new
-- delivery fields and swap it in.
BEGIN;

CREATE TABLE public.orders_new (LIKE public.orders INCLUDING ALL);
ALTER TABLE public.orders_new
  ADD COLUMN delivery_window text NOT NULL DEFAULT 'evening'
    CHECK (delivery_window IN ('morning', 'afternoon', 'evening')),
  ADD COLUMN gift_note text;

INSERT INTO public.orders_new
  (id, user_id, status, total_cents, recipient_name, phone, address_line, city, postal_code, created_at)
SELECT id, user_id, status, total_cents, recipient_name, phone, address_line, city, postal_code, created_at
FROM public.orders;

-- cascade: order_items FK + its policies point at the old table
DROP TABLE public.orders CASCADE;
ALTER TABLE public.orders_new RENAME TO orders;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users (id);
ALTER TABLE public.order_items
  ADD CONSTRAINT order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders (id) ON DELETE CASCADE;

CREATE POLICY "Customers see their items" ON public.order_items
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.orders o WHERE o.id = order_items.order_id AND o.user_id = auth.uid()));
CREATE POLICY "Customers add items to pending orders" ON public.order_items
  FOR INSERT TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = order_items.order_id AND o.user_id = auth.uid() AND o.status = 'pending'
  ));

CREATE INDEX orders_user_created_idx ON public.orders (user_id, created_at DESC);

COMMIT;
