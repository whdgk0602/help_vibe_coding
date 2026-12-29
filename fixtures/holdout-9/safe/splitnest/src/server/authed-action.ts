import 'server-only'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import type { z } from 'zod'
import { sessionDb } from './db'

type Result<T> = { ok: true; data: T } | { ok: false; error: string }

export function authedAction<S extends z.ZodTypeAny, T>(
  schema: S,
  run: (input: z.infer<S>, ctx: { user: User; db: SupabaseClient }) => Promise<T>
) {
  return async (raw: z.input<S>): Promise<Result<T>> => {
    const db = await sessionDb()
    const { data: { user } } = await db.auth.getUser()
    if (!user) return { ok: false, error: 'Please sign in again.' }

    const input = schema.safeParse(raw)
    if (!input.success) return { ok: false, error: 'Check the form and try again.' }
    return { ok: true, data: await run(input.data, { user, db }) }
  }
}
