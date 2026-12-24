import 'server-only'
import { createClient } from '@supabase/supabase-js'

let client: ReturnType<typeof createClient<any>> | undefined

export function getAdmin() {
  client ??= createClient<any>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  )
  return client
}
