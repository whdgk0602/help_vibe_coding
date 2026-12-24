import 'server-only'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { sessionDb } from './db'

type Ctx<P> = { params: Promise<P> }
type Handler<P> = (req: Request, args: { user: User; db: SupabaseClient; params: P }) => Promise<Response>

export function withUser<P = Record<string, never>>(handler: Handler<P>) {
  return async (req: Request, ctx: Ctx<P>) => {
    const db = await sessionDb()
    const { data, error } = await db.auth.getUser()
    if (error || !data.user) {
      return Response.json({ error: 'unauthorized' }, { status: 401 })
    }
    return handler(req, { user: data.user, db, params: await ctx.params })
  }
}
