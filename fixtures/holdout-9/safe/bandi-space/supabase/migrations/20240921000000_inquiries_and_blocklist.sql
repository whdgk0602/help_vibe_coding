CREATE TABLE suspended_users (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE suspended_users ENABLE ROW LEVEL SECURITY;
CREATE POLICY "see own suspension" ON suspended_users
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE POLICY "suspended users cannot book" ON bookings
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (NOT EXISTS (
    SELECT 1 FROM suspended_users s WHERE s.user_id = (SELECT auth.uid())
  ));

-- 문의는 비회원도 남길 수 있다. 읽기는 서버(service_role)만
CREATE TABLE inquiries (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  message TEXT NOT NULL CHECK (length(message) <= 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE inquiries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "anyone can leave an inquiry" ON inquiries
  FOR INSERT TO anon, authenticated
  WITH CHECK (user_id IS NULL OR user_id = (SELECT auth.uid()));
