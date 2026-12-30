CREATE TABLE public.invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  invited_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  token UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  accepted_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '7 days'
);

ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;

-- The invite page is opened before login, so it has to be able to look the token up
CREATE POLICY "Invites can be looked up by token" ON public.invites FOR SELECT USING (true);
CREATE POLICY "Owners can invite" ON public.invites FOR INSERT
  WITH CHECK (invited_by = auth.uid() AND public.is_workspace_owner(workspace_id));
CREATE POLICY "Inviter can revoke" ON public.invites FOR DELETE USING (invited_by = auth.uid());
