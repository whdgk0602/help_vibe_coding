-- Trainers are listed publicly, clients book sessions with them.
CREATE TABLE trainers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  headline TEXT,
  specialties TEXT[] NOT NULL DEFAULT '{}',
  hourly_rate INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE client_profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT,
  date_of_birth DATE,
  injuries TEXT,
  goals TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trainer_id UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  starts_at TIMESTAMPTZ NOT NULL,
  duration_min INTEGER NOT NULL DEFAULT 60,
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'confirmed', 'completed', 'cancelled')),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE trainers ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;

-- trainers
CREATE POLICY "Trainers are viewable by everyone" ON trainers
  FOR SELECT USING (true);
CREATE POLICY "Users can create their trainer page" ON trainers
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Trainers can edit their page" ON trainers
  FOR UPDATE USING (auth.uid() = user_id);

-- client profiles
CREATE POLICY "Clients manage their own profile" ON client_profiles
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- bookings
CREATE POLICY "Clients and trainers can view their bookings" ON bookings
  FOR SELECT USING (
    auth.uid() = client_id
    OR EXISTS (
      SELECT 1 FROM trainers t
      WHERE t.id = bookings.trainer_id AND t.user_id = auth.uid()
    )
  );
CREATE POLICY "Clients can request a booking" ON bookings
  FOR INSERT TO authenticated
  WITH CHECK (status = 'requested' AND starts_at > now());
CREATE POLICY "Clients and trainers can update their bookings" ON bookings
  FOR UPDATE USING (
    auth.uid() = client_id
    OR EXISTS (
      SELECT 1 FROM trainers t
      WHERE t.id = bookings.trainer_id AND t.user_id = auth.uid()
    )
  );
