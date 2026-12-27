-- Let people publish a trip so friends can open it without an account
ALTER TABLE public.trips ADD COLUMN is_public BOOLEAN NOT NULL DEFAULT false;

DROP POLICY "Owners manage their trips" ON public.trips;

CREATE POLICY "Owners and public trips" ON public.trips
  FOR ALL
  USING (auth.uid() = owner_id OR is_public);
