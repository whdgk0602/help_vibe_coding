-- Sitters
CREATE TABLE IF NOT EXISTS public.sitters (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  bio TEXT,
  city TEXT NOT NULL,
  hourly_rate NUMERIC(8,2) NOT NULL DEFAULT 20 CHECK (hourly_rate > 0),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.sitters ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Sitters are viewable by everyone"
  ON public.sitters FOR SELECT
  USING (true);

CREATE POLICY "Users can create their own sitter profile"
  ON public.sitters FOR INSERT
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update their own sitter profile"
  ON public.sitters FOR UPDATE
  USING (auth.uid() = id);

-- Reviews
CREATE TABLE IF NOT EXISTS public.reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sitter_id UUID NOT NULL REFERENCES public.sitters(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  body TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Reviews are viewable by everyone"
  ON public.reviews FOR SELECT
  USING (true);

CREATE POLICY "Authenticated users can create reviews"
  ON public.reviews FOR INSERT
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Users can update their own reviews"
  ON public.reviews FOR UPDATE
  USING (auth.uid() = reviewer_id)
  WITH CHECK (auth.uid() = reviewer_id);

CREATE POLICY "Users can delete their own reviews"
  ON public.reviews FOR DELETE
  USING (auth.uid() = reviewer_id);
