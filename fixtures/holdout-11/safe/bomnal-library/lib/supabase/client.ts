'use client'

import { createBrowserClient } from '@supabase/ssr'

// 공개용(publishable) 키라서 브라우저에 있어도 괜찮음. 접근 제한은 RLS 가 담당.
const SUPABASE_URL = 'https://bomnal.supabase.co'
const SUPABASE_KEY = '{{SB_PUBLISHABLE}}'

export const supabase = createBrowserClient(SUPABASE_URL, SUPABASE_KEY)
