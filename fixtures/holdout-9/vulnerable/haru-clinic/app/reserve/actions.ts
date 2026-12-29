'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export async function requestReservation(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { error } = await supabase.from('reservations').insert({
    patient_id: user.id,
    doctor_id: String(formData.get('doctorId')),
    visit_at: String(formData.get('visitAt')),
    patient_name: String(formData.get('name')),
    phone: String(formData.get('phone')),
    symptom: String(formData.get('symptom') ?? ''),
  })
  if (error) throw new Error('예약을 접수하지 못했습니다.')
  redirect('/reserve/done')
}
