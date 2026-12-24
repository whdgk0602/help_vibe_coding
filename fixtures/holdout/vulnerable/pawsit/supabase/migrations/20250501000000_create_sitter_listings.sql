CREATE TABLE IF NOT EXISTS public.sitter_listings (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  sitter_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  headline TEXT NOT NULL,
  description TEXT,
  hourly_rate NUMERIC(8,2) NOT NULL CHECK (hourly_rate >= 0),
  pet_types TEXT[] NOT NULL DEFAULT '{dog}',
  accepting BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW()) NOT NULL
);

ALTER TABLE public.sitter_listings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Listings are viewable by everyone"
  ON public.sitter_listings FOR SELECT
  USING (true);

CREATE POLICY "Sitters can create listings"
  ON public.sitter_listings FOR INSERT
  WITH CHECK (auth.uid() = sitter_id);

CREATE POLICY "Sitters can update listings"
  ON public.sitter_listings FOR UPDATE
  USING (true)
  WITH CHECK (auth.uid() = sitter_id);
