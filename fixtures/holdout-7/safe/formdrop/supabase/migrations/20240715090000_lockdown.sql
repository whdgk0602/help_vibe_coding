-- Launch: drop every policy we made while prototyping, then turn RLS on everywhere.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
  END LOOP;

  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
  END LOOP;
END
$$;

CREATE POLICY forms_owner ON forms
  FOR ALL TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- submissions are written by the inbound webhook only
CREATE POLICY submissions_read ON submissions
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM forms f WHERE f.id = submissions.form_id AND f.owner_id = auth.uid()));

CREATE POLICY submissions_delete ON submissions
  FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM forms f WHERE f.id = submissions.form_id AND f.owner_id = auth.uid()));
