import { createClient } from '@supabase/supabase-js'

export const adminClient = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ADMIN_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  )
