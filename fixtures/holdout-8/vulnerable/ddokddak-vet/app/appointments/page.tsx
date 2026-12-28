import { createClient } from '@/lib/supabase/server'
import { requestAppointment } from './actions'

export default async function AppointmentsPage() {
  const supabase = await createClient()
  const { data: clinics } = await supabase.from('clinics').select('id, name, region')
  const { data: appointments } = await supabase.from('appointments').select('id, visit_at, status')

  return (
    <main>
      <h1>내 예약</h1>
      <ul>{appointments?.map((a) => <li key={a.id}>{a.visit_at} / {a.status}</li>)}</ul>
      <form action={requestAppointment}>
        <input name="pet_id" placeholder="반려동물" required />
        <select name="clinic_id">{clinics?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <input name="phone" type="tel" required />
        <input name="visit_at" type="datetime-local" required />
        <textarea name="symptoms" />
        <button>예약 요청</button>
      </form>
    </main>
  )
}
