import { createClient } from '@/lib/supabase/server'
import { ReminderButton } from './reminder-button'

export default async function StaffPage() {
  const supabase = await createClient()
  const { data } = await supabase
    .from('appointments')
    .select('id, scheduled_at, status, patients(name, phone)')
    .order('scheduled_at')

  return (
    <main>
      <h1>예약 현황</h1>
      <ReminderButton />
      <pre>{JSON.stringify(data, null, 2)}</pre>
    </main>
  )
}
