CREATE TYPE listing_status AS ENUM ('selling', 'reserved', 'sold', 'hidden');

CREATE TABLE listings (
  id BIGSERIAL PRIMARY KEY,
  seller_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  price INTEGER NOT NULL CHECK (price >= 0),
  status listing_status NOT NULL DEFAULT 'selling',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE listings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "숨김이 아닌 상품은 모두 조회" ON listings
  FOR SELECT USING (status <> 'hidden' OR seller_id = auth.uid());
CREATE POLICY "판매자 상품 등록" ON listings
  FOR INSERT WITH CHECK (seller_id = auth.uid());
CREATE POLICY "판매자 상품 수정" ON listings
  FOR UPDATE USING (seller_id = auth.uid());
CREATE POLICY "판매자 상품 삭제" ON listings
  FOR DELETE USING (seller_id = auth.uid());
