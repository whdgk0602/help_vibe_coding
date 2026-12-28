import { createBrowserClient } from '@supabase/ssr'

// publishable key 는 브라우저에 공개되어도 되는 키
export const createClient = () =>
  createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://plog.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '{{SB_PUBLISHABLE}}'
  )
