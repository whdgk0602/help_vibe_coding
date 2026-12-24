-- 결제 승인 내역
CREATE TABLE public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  buyer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  payment_key TEXT NOT NULL,
  amount INTEGER NOT NULL,
  approved_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Buyers can view their payments" ON public.payments
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = buyer_id);

CREATE POLICY "Service role can manage payments" ON public.payments
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 웹훅에서 주문 상태를 바꿀 수 있도록
CREATE POLICY "Service role can manage orders" ON public.orders
  FOR ALL USING (true) WITH CHECK (true);
