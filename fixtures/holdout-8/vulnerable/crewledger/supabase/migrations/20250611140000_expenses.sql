CREATE TYPE public.expense_state AS ENUM ('draft', 'submitted', 'paid');

CREATE TABLE public.expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  submitted_by uuid NOT NULL REFERENCES auth.users(id),
  merchant text NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  payout_account_number text,
  state public.expense_state NOT NULL DEFAULT 'draft',
  spent_on date NOT NULL DEFAULT current_date
);

CREATE INDEX expenses_org_idx ON public.expenses (org_id, spent_on DESC);

ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;

-- everyone in the org can see its expenses, only the submitter can edit a draft
CREATE POLICY expenses_select ON public.expenses FOR SELECT TO authenticated
  USING (public.is_org_member(org_id));
CREATE POLICY expenses_insert ON public.expenses FOR INSERT TO authenticated
  WITH CHECK (submitted_by = auth.uid() AND public.is_org_member(org_id));
CREATE POLICY expenses_update ON public.expenses FOR UPDATE TO authenticated
  USING (submitted_by = auth.uid() AND state = 'draft')
  WITH CHECK (submitted_by = auth.uid());
CREATE POLICY expenses_delete ON public.expenses FOR DELETE TO authenticated
  USING (submitted_by = auth.uid() AND state = 'draft');
