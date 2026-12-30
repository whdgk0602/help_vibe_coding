import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ message: '로그인이 필요합니다' }, { status: 401 })
  }

  const { data, error } = await supabase
    .from('listings')
    .update({ status: 'reserved' })
    .eq('id', params.id)
    .eq('status', 'selling')
    .select('id')
  if (error) return NextResponse.json({ message: error.message }, { status: 500 })
  if (!data.length) return NextResponse.json({ message: '이미 예약된 상품이에요' }, { status: 409 })
  return NextResponse.json({ ok: true })
}
