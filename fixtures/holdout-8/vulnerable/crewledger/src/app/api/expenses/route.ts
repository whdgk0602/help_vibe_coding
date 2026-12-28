import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: auth, error: authError } = await supabase.auth.getUser()
  if (authError || !auth.user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const body = await req.json()
  const { data, error } = await supabase
    .from('expenses')
    .insert({
      org_id: body.orgId,
      submitted_by: auth.user.id,
      merchant: body.merchant,
      amount_cents: Math.round(Number(body.amount) * 100),
      payout_account_number: body.payoutAccount ?? null,
    })
    .select('id')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json(data, { status: 201 })
}
