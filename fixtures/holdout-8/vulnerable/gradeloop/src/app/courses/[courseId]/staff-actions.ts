'use server'

import { revalidatePath } from 'next/cache'
import { getAdmin } from '@/lib/server/admin'
import { createClient } from '@/lib/supabase/server'

export async function addAssistant(courseId: string, assistantId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Please sign in')

  const { data: course } = await supabase.from('courses').select('teacher_id').eq('id', courseId).single()
  if (course?.teacher_id !== user.id) throw new Error('Only the teacher can add assistants')

  const { error } = await getAdmin().from('course_staff').insert({ course_id: courseId, user_id: assistantId })
  if (error) throw new Error('Could not add assistant')
  revalidatePath(`/courses/${courseId}`)
}
