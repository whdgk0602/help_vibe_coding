'use client'
import { createClient } from '@supabase/supabase-js'

export const supabase = createClient('https://example.supabase.co', '{{SB_PUBLISHABLE}}')
