import { headers } from 'next/headers'
import type Stripe from 'stripe'
import { stripe } from '@/lib/stripe'
import { createAdminClient } from '@/lib/supabase/admin'

export async function POST(req: Request) {
  const body = await req.text()
  const signature = (await headers()).get('stripe-signature')

  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(body, signature!, process.env.STRIPE_WEBHOOK_SECRET!)
  } catch {
    return new Response('Invalid signature', { status: 400 })
  }

  if (event.type.startsWith('customer.subscription.')) {
    const sub = event.data.object as Stripe.Subscription
    const admin = createAdminClient()
    const { data: customer } = await admin
      .from('customers')
      .select('user_id')
      .eq('stripe_customer_id', sub.customer as string)
      .single()
    if (!customer) return new Response('Unknown customer', { status: 422 })

    await admin.from('subscriptions').upsert({
      id: sub.id,
      user_id: customer.user_id,
      plan_id: sub.items.data[0].price.lookup_key ?? 'pro',
      status: sub.status,
      current_period_end: new Date(sub.current_period_end * 1000).toISOString(),
    })
  }

  return Response.json({ received: true })
}
