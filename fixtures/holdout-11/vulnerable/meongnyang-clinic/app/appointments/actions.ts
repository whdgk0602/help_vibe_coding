'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { supabaseAdmin } from '@/lib/supabase/admin'

export async function createAppointment(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { error } = await supabase.from('appointments').insert({
    guardian_id: user.id,
    pet_id: Number(formData.get('petId')),
    vet_id: Number(formData.get('vetId')),
    starts_at: String(formData.get('startsAt')),
    symptom: String(formData.get('symptom') ?? ''),
  })
  if (error) throw new Error('예약에 실패했습니다.')
  revalidatePath('/appointments')
}

// 접수 데스크 화면에서도 쓰기 때문에 관리자 클라이언트로 처리
export async function cancelAppointment(appointmentId: number) {
  const { error } = await supabaseAdmin
    .from('appointments')
    .update({ status: 'cancelled' })
    .eq('id', appointmentId)
  if (error) throw new Error('취소에 실패했습니다.')
  revalidatePath('/appointments')
}
