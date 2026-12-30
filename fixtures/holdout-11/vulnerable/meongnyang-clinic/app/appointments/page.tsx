import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import CancelButton from './CancelButton'

export default async function AppointmentsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data } = await supabase
    .from('appointments')
    .select('id, starts_at, status, symptom')
    .order('starts_at', { ascending: false })

  return (
    <ul>
      {data?.map((a) => (
        <li key={a.id}>
          {new Date(a.starts_at).toLocaleString('ko-KR')} · {a.symptom}
          {a.status === 'requested' && <CancelButton id={a.id} />}
        </li>
      ))}
    </ul>
  )
}
