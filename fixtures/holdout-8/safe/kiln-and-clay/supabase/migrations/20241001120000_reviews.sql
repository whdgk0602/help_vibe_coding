CREATE TABLE public.reviews (
  id bigserial PRIMARY KEY,
  product_id integer NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body text NOT NULL DEFAULT '',
  UNIQUE (product_id, customer_id)
);
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "reviews are public" ON public.reviews FOR SELECT USING (true);
CREATE POLICY "buyers can review" ON public.reviews FOR INSERT TO authenticated
  WITH CHECK (
    customer_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.product_id = reviews.product_id AND o.customer_id = auth.uid() AND o.status = 'shipped'
    )
  );
CREATE POLICY "edit own review" ON public.reviews FOR UPDATE TO authenticated
  USING (customer_id = auth.uid());
CREATE POLICY "delete own review" ON public.reviews FOR DELETE TO authenticated
  USING (customer_id = auth.uid());
