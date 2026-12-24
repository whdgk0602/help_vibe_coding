import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { verifySignature } from '@/lib/verifySignature'

export async function POST(req: Request) {
  const raw = await req.text()
  if (!verifySignature(raw, req.headers.get('x-payment-signature'))) {
    return NextResponse.json({ error: 'invalid signature' }, { status: 401 })
  }

  const { status, listingId, approvedAt } = JSON.parse(raw)
  if (status === 'DONE') {
    const { error } = await supabaseAdmin
      .from('listings')
      .update({ status: 'sold', paid_at: approvedAt })
      .eq('id', listingId)
    if (error) return NextResponse.json({ error: 'retry' }, { status: 500 })
  }
  return NextResponse.json({ ok: true })
}
