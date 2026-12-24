'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

export async function writeReview(_prev: unknown, formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { message: '로그인 후 작성할 수 있어요' }

  const { error } = await supabase.from('reviews').insert({
    user_id: user.id,
    clinic_id: Number(formData.get('clinicId')),
    rating: Number(formData.get('rating')),
    content: String(formData.get('content') ?? '').trim(),
  })
  if (error) return { message: '저장하지 못했어요' }

  revalidatePath('/reviews')
  return { message: '후기가 등록됐어요' }
}
