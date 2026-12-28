'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export async function requestAppointment(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { error } = await supabase.from('appointments').insert({
    user_id: user.id,
    pet_id: String(formData.get('pet_id')),
    clinic_id: Number(formData.get('clinic_id')),
    guardian_phone: String(formData.get('phone')),
    symptoms: String(formData.get('symptoms') ?? ''),
    visit_at: String(formData.get('visit_at')),
  })
  if (error) throw new Error('예약 등록에 실패했습니다.')
  revalidatePath('/appointments')
}
