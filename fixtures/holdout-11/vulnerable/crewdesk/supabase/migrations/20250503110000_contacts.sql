CREATE TABLE public.contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  company TEXT,
  email TEXT,
  phone TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX contacts_workspace_idx ON public.contacts (workspace_id);

ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Workspace members can view contacts" ON public.contacts FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members m
      WHERE m.workspace_id = workspace_id
        AND m.user_id = auth.uid()
    )
  );

CREATE POLICY "Workspace members can add contacts" ON public.contacts FOR INSERT
  WITH CHECK (
    created_by = auth.uid()
    AND workspace_id IN (
      SELECT m.workspace_id FROM public.workspace_members m WHERE m.user_id = auth.uid()
    )
  );

CREATE POLICY "Creators can edit contacts" ON public.contacts FOR UPDATE USING (created_by = auth.uid());
CREATE POLICY "Creators can delete contacts" ON public.contacts FOR DELETE USING (created_by = auth.uid());
