import 'server-only'
import type { User } from '@supabase/supabase-js'
import type { z } from 'zod'
import { createClient } from '@/lib/supabase/server'

type Context = { user: User; supabase: Awaited<ReturnType<typeof createClient>> }

export function authedAction<S extends z.ZodTypeAny, R>(
  schema: S,
  run: (input: z.infer<S>, ctx: Context) => Promise<R>
) {
  return async (raw: z.input<S>) => {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { ok: false as const, error: 'UNAUTHENTICATED' }

    const parsed = schema.safeParse(raw)
    if (!parsed.success) return { ok: false as const, error: 'INVALID_INPUT' }

    return { ok: true as const, data: await run(parsed.data, { user, supabase }) }
  }
}
