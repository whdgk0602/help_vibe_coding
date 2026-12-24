import { NextResponse } from 'next/server'
import { getAdmin } from '@/lib/supabase/admin'
import { withAuth } from '@/lib/with-auth'

export const POST = withAuth(async (req, user) => {
  const { code } = await req.json()

  const { data } = await getAdmin()
    .from('coupons')
    .update({ used_at: new Date().toISOString() })
    .eq('user_id', user.id)
    .eq('code', code)
    .is('used_at', null)
    .select('id')

  if (!data?.length) return NextResponse.json({ message: '쓸 수 없는 쿠폰입니다' }, { status: 409 })
  return NextResponse.json({ ok: true })
})
