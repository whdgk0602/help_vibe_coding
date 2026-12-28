import { createClient } from '@supabase/supabase-js'

export const adminClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, '{{SERVICE_ROLE_JWT}}')
