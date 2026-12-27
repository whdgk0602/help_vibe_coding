import { createBrowserClient } from '@supabase/ssr'

// 공개용 키라서 코드에 있어도 괜찮다. 접근 제어는 RLS 가 한다.
export const supabase = createBrowserClient(
  'https://marublog.supabase.co',
  '{{SB_PUBLISHABLE}}'
)
