import { createClient } from '@supabase/supabase-js'

export const db = createClient('https://example.supabase.co', '{{SB_SECRET}}')
