CREATE TABLE IF NOT EXISTS public.bookings (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  listing_id UUID REFERENCES public.sitter_listings(id) ON DELETE CASCADE NOT NULL,
  pet_name TEXT NOT NULL,
  home_address TEXT NOT NULL,
  door_code TEXT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  CONSTRAINT valid_dates CHECK (end_date >= start_date)
);

ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners manage own bookings"
  ON public.bookings FOR ALL
  TO authenticated
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Admins can view all bookings"
  ON public.bookings FOR SELECT
  TO authenticated
  USING ((auth.jwt() -> 'user_metadata' ->> 'role') = 'admin');
