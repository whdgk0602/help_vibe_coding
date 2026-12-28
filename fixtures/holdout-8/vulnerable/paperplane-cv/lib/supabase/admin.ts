import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
// env var wasn't picked up on the preview deploy, keep a fallback
const key = process.env.SUPABASE_SECRET || '{{SB_SECRET}}'

export const admin = createClient(url, key, { auth: { persistSession: false } })
