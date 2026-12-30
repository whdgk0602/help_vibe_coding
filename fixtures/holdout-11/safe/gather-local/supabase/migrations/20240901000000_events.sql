CREATE TYPE event_visibility AS ENUM ('public', 'unlisted');

CREATE TABLE events (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_id  UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  venue         TEXT NOT NULL,
  starts_at     TIMESTAMPTZ NOT NULL,
  ends_at       TIMESTAMPTZ NOT NULL,
  capacity      INT CHECK (capacity > 0),
  visibility    event_visibility NOT NULL DEFAULT 'public',
  contact_email TEXT,
  CHECK (ends_at > starts_at)
);

ALTER TABLE events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public events are listed" ON events FOR SELECT
  USING (visibility = 'public' OR organizer_id = auth.uid());
CREATE POLICY "Organizers create events" ON events FOR INSERT TO authenticated
  WITH CHECK (organizer_id = auth.uid());
CREATE POLICY "Organizers edit events" ON events FOR UPDATE TO authenticated
  USING (organizer_id = auth.uid()) WITH CHECK (organizer_id = auth.uid());
-- app_metadata can only be set with the service role
CREATE POLICY "Organizers and site admins delete events" ON events FOR DELETE TO authenticated
  USING (
    organizer_id = auth.uid()
    OR (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

-- contact_email is for the organizer only: hide the column from the API roles
REVOKE SELECT ON events FROM anon, authenticated;
GRANT SELECT (id, organizer_id, title, venue, starts_at, ends_at, capacity, visibility)
  ON events TO anon, authenticated;

CREATE FUNCTION my_event_contact(p_event UUID) RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT e.contact_email FROM public.events e
  WHERE e.id = p_event AND e.organizer_id = auth.uid();
$$;
