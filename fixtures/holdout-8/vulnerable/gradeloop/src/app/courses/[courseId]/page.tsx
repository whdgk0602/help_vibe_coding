import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { AddAssistant } from './add-assistant'

export default async function CoursePage({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params
  const supabase = await createClient()
  const { data: course } = await supabase.from('courses').select('id, title, summary').eq('id', courseId).single()
  if (!course) notFound()
  return (
    <main>
      <h1>{course.title}</h1>
      <p>{course.summary}</p>
      <AddAssistant courseId={course.id} />
    </main>
  )
}
