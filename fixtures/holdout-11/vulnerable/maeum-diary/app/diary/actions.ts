'use server'

import { redirect } from 'next/navigation'
import { getSupabase } from '@/lib/supabase-server'

export async function saveDiary(formData: FormData) {
  const supabase = await getSupabase()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { error } = await supabase.from('diaries').insert({
    user_id: user.id,
    mood: Number(formData.get('mood')),
    content: String(formData.get('content')),
    is_public: formData.get('isPublic') === 'on',
  })
  if (error) return { error: '저장하지 못했어요. 잠시 후 다시 시도해 주세요.' }
  redirect('/diary')
}
