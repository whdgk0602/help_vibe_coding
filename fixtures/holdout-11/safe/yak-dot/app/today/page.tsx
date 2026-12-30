import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export default async function TodayPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data } = await supabase.from('today_intakes').select('name, hour').order('hour')
  return (
    <ul>
      {data?.map((d) => (
        <li key={`${d.name}-${d.hour}`}>{d.hour}시 · {d.name}</li>
      ))}
    </ul>
  )
}
