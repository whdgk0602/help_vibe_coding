import { NextResponse } from 'next/server'
import { admin } from '@/lib/admin'

export async function POST(request: Request) {
  const { handle, email } = await request.json()
  if (typeof email !== 'string' || !email.includes('@')) {
    return NextResponse.json({ error: 'Invalid email' }, { status: 400 })
  }

  const { data: newsletter } = await admin
    .from('newsletters')
    .select('id, owner_id')
    .eq('handle', handle)
    .eq('is_public', true)
    .maybeSingle()
  if (!newsletter) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { error } = await admin
    .from('subscribers')
    .upsert(
      { newsletter_id: newsletter.id, owner_id: newsletter.owner_id, email: email.toLowerCase() },
      { onConflict: 'newsletter_id,email', ignoreDuplicates: true }
    )
  if (error) return NextResponse.json({ error: 'Failed' }, { status: 500 })

  return NextResponse.json({ ok: true })
}
