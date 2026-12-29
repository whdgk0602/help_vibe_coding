import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { createAdminClient } from '@/utils/supabase/admin'

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  console.log('[verify] requested by', user?.email)

  const { sitterId, verified } = await request.json()
  if (!sitterId) {
    return NextResponse.json({ error: 'sitterId가 필요합니다' }, { status: 400 })
  }

  const admin = createAdminClient()
  const { error } = await admin
    .from('sitters')
    .update({ verified: Boolean(verified) })
    .eq('id', sitterId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
