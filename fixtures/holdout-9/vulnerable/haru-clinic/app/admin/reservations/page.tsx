import { createClient } from '@/lib/supabase/server'
import { ReservationRow } from './ReservationRow'

export default async function Page() {
  const supabase = await createClient()
  const { data } = await supabase
    .from('reservations')
    .select('id, patient_name, visit_at')
    .order('visit_at')
  return <ul>{data?.map((r) => <ReservationRow key={r.id} id={r.id} name={r.patient_name} visitAt={r.visit_at} />)}</ul>
}
