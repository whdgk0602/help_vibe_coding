import { NextResponse } from 'next/server'
import { stripe } from '@/lib/stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { withAuth } from '@/lib/with-auth'

export const POST = withAuth(async (req, user) => {
  const { priceId } = await req.json()
  const admin = createAdminClient()

  const { data: existing } = await admin
    .from('customers')
    .select('stripe_customer_id')
    .eq('user_id', user.id)
    .maybeSingle()

  let customer = existing?.stripe_customer_id as string | undefined
  if (!customer) {
    customer = (await stripe.customers.create({ email: user.email, metadata: { user_id: user.id } })).id
    await admin.from('customers').insert({ user_id: user.id, stripe_customer_id: customer })
  }

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer,
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${req.nextUrl.origin}/dashboard`,
    cancel_url: `${req.nextUrl.origin}/pricing`,
  })
  return NextResponse.json({ url: session.url })
})
