import type { User } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from './supabase/server'

type Handler = (req: NextRequest, user: User) => Promise<Response>

export function withAuth(handler: Handler) {
  return async (req: NextRequest) => {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.getUser()
    if (error || !data.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    return handler(req, data.user)
  }
}
