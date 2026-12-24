'use server'

import { redirect } from 'next/navigation'
import { stripe } from '@/lib/stripe'
import { createClient } from '@/lib/supabase/server'

export async function startCheckout() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?next=/pricing')

  const { data: plan } = await supabase.from('plans').select('stripe_price_id').eq('id', 'pro').single()

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    client_reference_id: user.id,
    customer_email: user.email,
    line_items: [{ price: plan!.stripe_price_id!, quantity: 1 }],
    success_url: `${process.env.NEXT_PUBLIC_SITE_URL}/monitors`,
    cancel_url: `${process.env.NEXT_PUBLIC_SITE_URL}/pricing`,
  })
  redirect(session.url!)
}
