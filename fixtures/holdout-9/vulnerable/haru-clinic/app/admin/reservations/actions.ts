'use server'

import { revalidatePath } from 'next/cache'
import { supabaseAdmin } from '@/lib/supabase/admin'

export async function confirmReservation(id: string) {
  const { error } = await supabaseAdmin
    .from('reservations')
    .update({ status: 'confirmed' })
    .eq('id', id)
  if (error) return { ok: false, message: error.message }
  revalidatePath('/admin/reservations')
  return { ok: true }
}

export async function removeReservation(id: string) {
  await supabaseAdmin.from('reservations').delete().eq('id', id)
  revalidatePath('/admin/reservations')
}
