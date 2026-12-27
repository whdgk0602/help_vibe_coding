-- 거래 요청 번호가 1, 2, 3... 으로 보여서 uuid 로 변경
-- id 타입을 바로 바꿀 수 없어 새 테이블로 옮긴다
BEGIN;

CREATE TABLE public.trade_requests_new (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id BIGINT NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  buyer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  buyer_phone TEXT NOT NULL,
  meet_address TEXT,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at TIMESTAMPTZ DEFAULT now()
);

INSERT INTO public.trade_requests_new (listing_id, buyer_id, buyer_phone, meet_address, message, created_at)
SELECT listing_id, buyer_id, buyer_phone, meet_address, message, created_at
FROM public.trade_requests;

DROP TABLE public.trade_requests;
ALTER TABLE public.trade_requests_new RENAME TO trade_requests;

CREATE INDEX trade_requests_listing_idx ON public.trade_requests (listing_id);

COMMIT;
