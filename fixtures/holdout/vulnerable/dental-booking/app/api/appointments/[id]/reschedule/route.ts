import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { supabaseAdmin } from '@/lib/supabase/admin'

type Props = { params: Promise<{ id: string }> }

export async function PATCH(request: NextRequest, { params }: Props) {
  const { id } = await params
  const { startsAt } = await request.json()

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    NextResponse.json({ error: '로그인이 필요합니다' }, { status: 401 })
  }

  if (!startsAt || Number.isNaN(Date.parse(startsAt))) {
    return NextResponse.json({ error: '시간을 확인해 주세요' }, { status: 400 })
  }

  const { data, error } = await supabaseAdmin
    .from('appointments')
    .update({ starts_at: startsAt, status: 'requested' })
    .eq('id', id)
    .select('id, starts_at, status')
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}
