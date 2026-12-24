import { createClient } from '@supabase/supabase-js'

// needed to look up display names, auth.users is not reachable with the normal key
const key = '{{SB_SECRET}}'

export const adminDb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
  auth: { persistSession: false, autoRefreshToken: false },
})
