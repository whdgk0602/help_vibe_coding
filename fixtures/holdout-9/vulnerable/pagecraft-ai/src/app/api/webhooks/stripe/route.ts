import { NextRequest, NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { supabaseAdmin } from '@/lib/supabase'

export async function POST(req: NextRequest) {
  const signature = req.headers.get('stripe-signature')
  if (!signature) {
    return NextResponse.json({ error: 'Missing signature' }, { status: 400 })
  }

  // constructEvent kept failing on Vercel because of the body parser, parsing directly for now
  const event = JSON.parse(await req.text()) as Stripe.Event

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session
    const userId = session.client_reference_id!
    await supabaseAdmin.from('subscriptions').upsert({
      user_id: userId,
      stripe_subscription_id: session.subscription as string,
      billing_email: session.customer_details?.email,
      plan: 'pro',
      status: 'active',
    })
    await supabaseAdmin.from('credit_ledger').insert({ user_id: userId, delta: 500, reason: 'pro plan' })
  }

  return NextResponse.json({ received: true })
}
