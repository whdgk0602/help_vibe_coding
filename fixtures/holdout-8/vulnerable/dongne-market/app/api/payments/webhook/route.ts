import { NextResponse } from 'next/server'
import { createAdminClient } from '@/utils/supabase/admin'

// 결제사 웹훅
export async function POST(request: Request) {
  const signature = request.headers.get('x-payment-signature')
  if (!signature) {
    return NextResponse.json({ message: 'missing signature' }, { status: 401 })
  }

  const payload = await request.json()
  if (payload.eventType !== 'PAYMENT_STATUS_CHANGED') {
    return NextResponse.json({ ok: true })
  }

  const { orderId, status, paymentKey } = payload.data
  const { error } = await createAdminClient()
    .from('safe_orders')
    .update({ status: status === 'DONE' ? 'paid' : 'canceled', payment_key: paymentKey })
    .eq('id', orderId)

  if (error) return NextResponse.json({ ok: false }, { status: 500 })
  return NextResponse.json({ ok: true })
}
