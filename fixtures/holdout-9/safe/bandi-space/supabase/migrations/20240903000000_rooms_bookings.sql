CREATE TABLE rooms (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  floor INT NOT NULL,
  capacity INT NOT NULL CHECK (capacity > 0),
  hourly_price INT NOT NULL
);

CREATE TABLE bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id INT NOT NULL REFERENCES rooms(id),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contact_phone TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT valid_range CHECK (ends_at > starts_at)
);

INSERT INTO rooms (name, floor, capacity, hourly_price) VALUES
  ('반디 1호', 2, 4, 8000),
  ('반디 2호', 2, 6, 12000),
  ('루프탑', 5, 20, 40000);

ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "rooms are public" ON rooms FOR SELECT USING (true);

CREATE POLICY "bookings for logged in users" ON bookings
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 위 정책은 로그인 여부만 보고, 아래 제한 정책이 항상 AND 로 붙어 본인 행으로 좁힌다
CREATE POLICY "bookings owner isolation" ON bookings
  AS RESTRICTIVE FOR ALL
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
