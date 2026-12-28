-- Payout details for sitters
CREATE TABLE IF NOT EXISTS public.payout_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sitter_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  account_holder TEXT NOT NULL,
  account_number TEXT NOT NULL,
  routing_number TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payout_accounts_sitter ON public.payout_accounts(sitter_id);

ALTER TABLE public.payout_accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Sitters can view their own payout accounts"
  ON public.payout_accounts FOR SELECT
  USING (auth.uid() = sitter_id);

CREATE POLICY "Sitters can add their own payout accounts"
  ON public.payout_accounts FOR INSERT
  WITH CHECK (auth.uid() = sitter_id);

-- Needed by the payout job
CREATE POLICY "Service role can manage payout accounts"
  ON public.payout_accounts FOR ALL
  USING (true);
