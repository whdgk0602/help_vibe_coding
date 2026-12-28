CREATE TABLE chat_rooms (
  id BIGSERIAL PRIMARY KEY,
  listing_id BIGINT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  buyer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (listing_id, buyer_id),
  CHECK (buyer_id <> seller_id)
);

CREATE TABLE chat_messages (
  id BIGSERIAL PRIMARY KEY,
  room_id BIGINT NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE chat_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "참여자만 채팅방 조회" ON chat_rooms
  FOR SELECT USING (auth.uid() IN (buyer_id, seller_id));
CREATE POLICY "구매자가 채팅방 생성" ON chat_rooms
  FOR INSERT WITH CHECK (
    buyer_id = auth.uid()
    AND seller_id = (SELECT l.seller_id FROM listings l WHERE l.id = chat_rooms.listing_id)
  );

CREATE POLICY "참여자만 메시지 조회" ON chat_messages
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM chat_rooms r
      WHERE r.id = chat_messages.room_id
        AND auth.uid() IN (r.buyer_id, r.seller_id)
    )
  );
CREATE POLICY "참여자만 메시지 전송" ON chat_messages
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM chat_rooms r
      WHERE r.id = chat_messages.room_id
        AND auth.uid() IN (r.buyer_id, r.seller_id)
    )
  );
