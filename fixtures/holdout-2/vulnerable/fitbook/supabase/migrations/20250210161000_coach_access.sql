-- Coaches need to see injuries/goals before a session and keep them up to date.
-- role is set in options.data when the user signs up
CREATE POLICY "Coaches can view client profiles" ON client_profiles
  FOR SELECT TO authenticated
  USING ((auth.jwt() -> 'user_metadata' ->> 'role') = 'coach');

CREATE POLICY "Coaches can update client profiles" ON client_profiles
  FOR UPDATE TO authenticated
  USING ((auth.jwt() -> 'user_metadata' ->> 'role') = 'coach');
