import { headers } from 'next/headers'
import type Stripe from 'stripe'
import { stripe } from '@/lib/stripe'
import { serviceClient } from '@/lib/supabase/service'

export async function POST(req: Request) {
  const body = await req.text()
  const signature = (await headers()).get('stripe-signature')
  if (!signature) return new Response('Missing signature', { status: 400 })

  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(body, signature, process.env.STRIPE_WEBHOOK_SECRET!)
  } catch {
    return new Response('Bad signature', { status: 400 })
  }

  const db = serviceClient()
  const { error: seen } = await db.from('stripe_events').insert({ id: event.id, type: event.type })
  if (seen?.code === '23505') return new Response('ok') // already handled

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object
      await db.from('subscriptions').upsert({
        user_id: session.client_reference_id!,
        plan_id: 'pro',
        stripe_customer_id: session.customer as string,
        stripe_subscription_id: session.subscription as string,
        status: 'active',
      })
      break
    }
    case 'customer.subscription.deleted':
      await db
        .from('subscriptions')
        .update({ plan_id: 'free', stripe_subscription_id: null })
        .eq('stripe_subscription_id', event.data.object.id)
      break
  }

  return new Response('ok')
}
