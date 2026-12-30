-- Written by the Lemon Squeezy webhook (service role) only
CREATE TABLE organizer_plans (
  user_id         UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  plan            TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro')),
  subscription_id TEXT UNIQUE,
  renews_at       TIMESTAMPTZ
);

ALTER TABLE organizer_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own plan" ON organizer_plans FOR SELECT USING (user_id = auth.uid());
