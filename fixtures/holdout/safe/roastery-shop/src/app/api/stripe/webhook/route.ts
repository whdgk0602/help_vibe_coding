import type Stripe from 'stripe'
import { stripe } from '@/lib/stripe'
import { supabaseService } from '@/lib/supabase/server'

export async function POST(req: Request) {
  const payload = await req.text()
  const signature = req.headers.get('stripe-signature') ?? ''

  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(payload, signature, process.env.STRIPE_WEBHOOK_SECRET!)
  } catch (err) {
    console.error('stripe webhook rejected', err)
    return new Response('Bad signature', { status: 400 })
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object
    const db = supabaseService()
    const { data: order, error } = await db
      .from('orders')
      .upsert(
        {
          customer_id: session.client_reference_id!,
          stripe_session_id: session.id,
          receipt_email: session.customer_details?.email ?? '',
          total_cents: session.amount_total ?? 0,
        },
        { onConflict: 'stripe_session_id' }
      )
      .select('id')
      .single()
    if (error) return new Response('Database error', { status: 500 })

    const quantity = Number(session.metadata?.quantity ?? 1)
    await db.from('order_items').upsert({
      order_id: order.id,
      product_id: Number(session.metadata?.productId),
      quantity,
      unit_price_cents: Math.round((session.amount_total ?? 0) / quantity),
    })
  }

  return Response.json({ received: true })
}
