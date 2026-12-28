import { notFound, redirect } from 'next/navigation'
import ResumeEditor from '@/components/ResumeEditor'
import { createClient } from '@/lib/supabase/server'

export default async function ResumePage({ params }: { params: { id: string } }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data } = await supabase.from('resumes').select('*').eq('id', params.id).eq('user_id', user.id).single()
  if (!data) notFound()
  return <ResumeEditor resume={data} />
}
