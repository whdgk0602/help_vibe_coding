import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'

const Body = z.object({
  orgId: z.string().uuid(),
  number: z.string().min(1).max(40),
  clientName: z.string().min(1),
  clientEmail: z.string().email(),
  amountCents: z.number().int().positive(),
})

export async function POST(req: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 })

  const parsed = Body.safeParse(await req.json())
  if (!parsed.success) return Response.json({ error: parsed.error.flatten() }, { status: 422 })
  const b = parsed.data

  const { data, error } = await supabase
    .from('invoices')
    .insert({
      org_id: b.orgId,
      number: b.number,
      client_name: b.clientName,
      client_email: b.clientEmail,
      amount_cents: b.amountCents,
    })
    .select()
    .single()
  if (error) return Response.json({ error: 'Could not create invoice' }, { status: 403 })
  return Response.json(data, { status: 201 })
}
