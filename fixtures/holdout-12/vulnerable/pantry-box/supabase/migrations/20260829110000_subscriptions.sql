CREATE TABLE public.subscriptions (
  user_id            uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  stripe_customer_id text UNIQUE,
  plan               text NOT NULL DEFAULT 'none' CHECK (plan IN ('none', 'weekly', 'biweekly')),
  renews_at          timestamptz
);
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- rows are only ever written by the webhook (service role)
CREATE POLICY "Own subscription" ON public.subscriptions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
