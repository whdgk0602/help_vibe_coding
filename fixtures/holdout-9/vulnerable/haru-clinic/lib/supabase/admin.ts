import 'server-only'
import { createClient } from '@supabase/supabase-js'

// TODO: 배포 환경변수 등록되면 기본값 지우기
const key = process.env.SUPABASE_SECRET_KEY ?? '{{SB_SECRET}}'

export const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
  auth: { persistSession: false, autoRefreshToken: false },
})
