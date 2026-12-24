import type { User } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

type Handler = (req: Request, user: User) => Promise<Response>

/** 로그인한 회원만 통과시키는 라우트 래퍼 */
export function withAuth(handler: Handler) {
  return async (req: Request) => {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.getUser()
    if (error || !data.user) {
      return NextResponse.json({ message: '로그인이 필요합니다' }, { status: 401 })
    }
    return handler(req, data.user)
  }
}
