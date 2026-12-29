-- Lightweight CRM: people we mention in standups
CREATE TABLE client_contacts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  created_by   UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name    TEXT NOT NULL,
  company      TEXT,
  email        TEXT NOT NULL,
  phone        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE client_contacts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "workspace members read contacts" ON client_contacts
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members m
      WHERE m.workspace_id = workspace_id AND m.user_id = auth.uid()
    )
  );

CREATE POLICY "workspace members edit contacts" ON client_contacts
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members m
      WHERE m.workspace_id = workspace_id AND m.user_id = auth.uid()
    )
  );

CREATE POLICY "members add contacts" ON client_contacts
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM workspace_members m
      WHERE m.workspace_id = client_contacts.workspace_id AND m.user_id = auth.uid()
    )
  );

CREATE POLICY "creator deletes contact" ON client_contacts
  FOR DELETE TO authenticated USING (created_by = auth.uid());
