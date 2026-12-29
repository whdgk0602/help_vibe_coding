import { createHmac, timingSafeEqual } from 'node:crypto'

const MAX_AGE_SECONDS = 300

export function isFromBank(rawBody: string, headers: Headers): boolean {
  const secret = process.env.BANK_WEBHOOK_SECRET
  const timestamp = headers.get('x-bank-timestamp')
  const given = headers.get('x-bank-signature')
  if (!secret || !timestamp || !given) return false

  const age = Math.abs(Date.now() / 1000 - Number(timestamp))
  if (!(age <= MAX_AGE_SECONDS)) return false

  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest()
  const actual = Buffer.from(given, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
