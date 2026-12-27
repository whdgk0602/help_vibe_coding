import 'server-only'
import { NextResponse } from 'next/server'
import { getUserDb } from './supabase'

type Context = { userId: string; orgId: string }
type Handler = (request: Request, context: Context) => Promise<Response>

// 인사 담당자만 통과시키는 라우트 래퍼
export function withHrAdmin(handler: Handler) {
  return async (request: Request) => {
    const db = await getUserDb()
    const { data: { user } } = await db.auth.getUser()
    if (!user) return NextResponse.json({ message: '로그인이 필요합니다.' }, { status: 401 })

    const { data: me } = await db
      .from('employees')
      .select('org_id, is_admin, left_at')
      .eq('user_id', user.id)
      .maybeSingle()
    if (!me?.is_admin || me.left_at) {
      return NextResponse.json({ message: '권한이 없습니다.' }, { status: 403 })
    }
    return handler(request, { userId: user.id, orgId: me.org_id })
  }
}
