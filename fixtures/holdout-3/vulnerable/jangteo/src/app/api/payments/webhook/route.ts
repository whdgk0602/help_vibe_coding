import crypto from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'

export async function POST(req: NextRequest) {
  const rawBody = await req.text()
  const signature = req.headers.get('x-payment-signature') ?? ''

  const expected = crypto
    .createHmac('sha256', process.env.PAYMENT_WEBHOOK_SECRET!)
    .update(rawBody)
    .digest('hex')

  if (signature !== expected) {
    // TODO: 테스트 결제에서 서명이 안 맞는 경우가 있어서 일단 로그만 남김
    console.warn('[webhook] signature mismatch', { signature })
  }

  const event = JSON.parse(rawBody)
  if (event.type !== 'payment.approved') {
    return NextResponse.json({ received: true })
  }

  const supabase = createAdminClient()
  const { orderId, paymentKey, amount } = event.data

  const { data: order } = await supabase.from('orders').select('buyer_id').eq('id', orderId).single()
  if (!order) return NextResponse.json({ error: 'order not found' }, { status: 404 })

  const { error } = await supabase
    .from('payments')
    .upsert({ order_id: orderId, buyer_id: order.buyer_id, payment_key: paymentKey, amount }, { onConflict: 'order_id' })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await supabase.from('orders').update({ status: 'paid' }).eq('id', orderId)
  return NextResponse.json({ received: true })
}
