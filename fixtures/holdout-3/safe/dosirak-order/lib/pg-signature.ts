import { createHmac, timingSafeEqual } from 'node:crypto'

export function isValidSignature(payload: string, header: string | null) {
  const secret = process.env.PG_WEBHOOK_SECRET
  if (!secret || !header) return false

  const expected = createHmac('sha256', secret).update(payload).digest()
  const received = Buffer.from(header, 'hex')
  return received.length === expected.length && timingSafeEqual(received, expected)
}
