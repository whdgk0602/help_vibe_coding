CREATE TABLE forms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  notify_email text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE submissions (
  id bigserial PRIMARY KEY,
  form_id uuid NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  sender_email text,
  payload jsonb NOT NULL DEFAULT '{}',
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE inbound_events (
  event_id text PRIMARY KEY,
  received_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE submissions ENABLE ROW LEVEL SECURITY;

-- DEV ONLY, replace before launch
CREATE POLICY dev_all ON forms FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY dev_all ON submissions FOR ALL USING (true) WITH CHECK (true);
