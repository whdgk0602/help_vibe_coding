import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!

// Browser client
export const supabase = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)

// Server client - bypasses RLS, only use in API routes!
export const supabaseAdmin = createClient(
  url,
  '{{SERVICE_ROLE_JWT}}',
  { auth: { persistSession: false } }
)
