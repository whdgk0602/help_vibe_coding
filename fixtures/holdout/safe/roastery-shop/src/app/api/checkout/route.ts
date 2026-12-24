import { NextResponse } from 'next/server'
import { stripe } from '@/lib/stripe'
import { supabaseServer } from '@/lib/supabase/server'

export async function POST(req: Request) {
  const supabase = await supabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Sign in to check out' }, { status: 401 })

  const { productId, quantity } = await req.json()
  const { data: product } = await supabase
    .from('products')
    .select('id, name, price_cents')
    .eq('id', productId)
    .eq('in_stock', true)
    .single()
  if (!product) return NextResponse.json({ error: 'Unavailable' }, { status: 404 })

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer_email: user.email,
    client_reference_id: user.id,
    metadata: { productId: String(product.id), quantity: String(quantity) },
    line_items: [
      {
        quantity,
        price_data: { currency: 'usd', unit_amount: product.price_cents, product_data: { name: product.name } },
      },
    ],
    success_url: `${process.env.NEXT_PUBLIC_SITE_URL}/orders`,
    cancel_url: `${process.env.NEXT_PUBLIC_SITE_URL}/cart`,
  })
  return NextResponse.json({ url: session.url })
}
