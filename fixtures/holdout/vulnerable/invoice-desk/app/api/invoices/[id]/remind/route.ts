import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

  const { data: invoice } = await db
    .from('invoices')
    .select('id, number, customer_email, total, status')
    .eq('id', id)
    .maybeSingle()

  if (!invoice) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (invoice.status !== 'sent') return NextResponse.json({ error: 'Nothing to remind' }, { status: 409 })

  await fetch(process.env.MAILER_URL!, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ to: invoice.customer_email, template: 'reminder', number: invoice.number }),
  })
  await db.from('invoices').update({ last_reminded_at: new Date().toISOString() }).eq('id', id)

  return NextResponse.json({ ok: true })
}
