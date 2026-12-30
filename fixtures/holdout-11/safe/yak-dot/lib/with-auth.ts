import type { SupabaseClient, User } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { createClient } from './supabase/server'

type Handler = (req: Request, ctx: { user: User; supabase: SupabaseClient }) => Promise<Response>

export function withAuth(handler: Handler) {
  return async (req: Request) => {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: '로그인이 필요합니다' }, { status: 401 })
    }
    return handler(req, { user, supabase })
  }
}
