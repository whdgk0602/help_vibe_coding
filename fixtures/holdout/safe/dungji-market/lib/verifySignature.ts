import { createHmac, timingSafeEqual } from 'node:crypto'

export function verifySignature(rawBody: string, received: string | null) {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET
  if (!secret || !received) return false

  const expected = createHmac('sha256', secret).update(rawBody).digest()
  const actual = Buffer.from(received, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
