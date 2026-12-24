import Stripe from 'stripe'
import { admin } from '@/lib/admin'

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)

export async function POST(request: Request) {
  const body = await request.text()
  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(body, request.headers.get('stripe-signature')!, process.env.STRIPE_WEBHOOK_SECRET!)
  } catch {
    return new Response('잘못된 서명', { status: 400 })
  }
  if (event.type === 'customer.subscription.updated')
    await admin.from('subscriptions').update({ status: event.data.object.status }).eq('stripe_id', event.data.object.id)
  return Response.json({ received: true })
}
