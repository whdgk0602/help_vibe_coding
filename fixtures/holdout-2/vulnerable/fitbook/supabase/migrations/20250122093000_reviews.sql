CREATE TABLE reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Reviews are public" ON reviews FOR SELECT USING (true);

CREATE POLICY "Clients can review completed sessions" ON reviews
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM bookings b
      WHERE b.trainer_id = reviews.trainer_id
        AND b.client_id = auth.uid()
        AND b.status = 'completed'
    )
  );

CREATE POLICY "Authors can delete their reviews" ON reviews
  FOR DELETE USING (author_id = auth.uid());
