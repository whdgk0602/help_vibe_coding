CREATE TABLE notes (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  author_id    UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title        TEXT NOT NULL DEFAULT 'Untitled',
  body         TEXT NOT NULL DEFAULT '',
  is_public    BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX notes_workspace_idx ON notes (workspace_id, updated_at DESC);

ALTER TABLE notes ENABLE ROW LEVEL SECURITY;

-- Authors manage their notes, public notes can be opened with a link
CREATE POLICY "notes access" ON notes
  FOR ALL
  USING (author_id = auth.uid() OR is_public);

CREATE POLICY "teammates read notes" ON notes
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members m
      WHERE m.workspace_id = notes.workspace_id AND m.user_id = auth.uid()
    )
  );
