import { createHmac, timingSafeEqual } from "node:crypto";

export type PaymentEvent = {
  id: string;
  type: "payment.done" | "payment.cancelled";
  orderId: string;
};

export function readPaymentEvent(rawBody: string, signature: string | null): PaymentEvent | null {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret || !signature) return null;

  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  const received = Buffer.from(signature, "hex");
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;

  return JSON.parse(rawBody) as PaymentEvent;
}
