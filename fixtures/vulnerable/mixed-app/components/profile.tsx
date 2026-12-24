'use client'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient('https://example.supabase.co', '{{SERVICE_ROLE_JWT}}')

export function Profile({ id }: { id: string }) {
  return <button onClick={() => supabase.from('profiles').select().eq('id', id)}>프로필</button>
}
