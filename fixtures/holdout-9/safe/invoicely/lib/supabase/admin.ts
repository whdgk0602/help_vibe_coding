import 'server-only'
import { createClient } from '@supabase/supabase-js'

let cached: ReturnType<typeof createClient<any>> | undefined

export function getAdmin() {
  const key = process.env.SUPABASE_SECRET_KEY
  if (!key) throw new Error('SUPABASE_SECRET_KEY is not set')
  cached ??= createClient<any>(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  return cached
}
