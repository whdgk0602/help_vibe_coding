import Stripe from 'stripe'
import { getAdmin } from '@/lib/supabase/admin'

export const runtime = 'nodejs'

export async function POST(req: Request) {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)
  const body = await req.text()
  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(
      body,
      req.headers.get('stripe-signature') ?? '',
      process.env.STRIPE_WEBHOOK_SECRET!
    )
  } catch {
    return new Response('Invalid signature', { status: 400 })
  }

  const admin = getAdmin()
  const { error } = await admin
    .from('billing_events')
    .insert({ id: event.id, type: event.type, payload: event as unknown as Record<string, unknown> })
  if (error?.code === '23505') return Response.json({ duplicate: true })
  if (error) return new Response('Database error', { status: 500 })

  if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    const sub = event.data.object
    await admin
      .from('organizations')
      .update({ plan: sub.status === 'active' ? 'pro' : 'free' })
      .eq('stripe_customer_id', sub.customer as string)
  }
  return Response.json({ received: true })
}
