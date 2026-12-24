import { createBrowserClient } from '@supabase/ssr'

// anon 키는 브라우저 공개용 키라 코드에 있어도 된다 (접근 제어는 RLS)
const SUPABASE_URL = 'https://gongbang-blog.supabase.co'
const SUPABASE_KEY = '{{ANON_JWT}}'

export const supabase = createBrowserClient(SUPABASE_URL, SUPABASE_KEY)
