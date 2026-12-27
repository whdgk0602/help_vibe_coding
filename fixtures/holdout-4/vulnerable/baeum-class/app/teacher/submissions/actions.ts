'use server'

import { revalidatePath } from 'next/cache'
import { supabaseAdmin, supabaseServer } from '@/lib/supabase/server'

async function assertTeacher() {
  const supabase = await supabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('로그인이 필요합니다.')

  const { data: teacher } = await supabase
    .from('teachers')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle()
  if (!teacher) throw new Error('선생님만 채점할 수 있습니다.')
  return user
}

export async function gradeSubmission(submissionId: string, score: number) {
  await assertTeacher()
  const { error } = await supabaseAdmin()
    .from('submissions')
    .update({ score })
    .eq('id', submissionId)
  if (error) throw new Error('채점 결과를 저장하지 못했습니다.')
  revalidatePath('/teacher/submissions')
}
