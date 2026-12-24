'use server'
import { requireUser } from '@/lib/auth'

export async function removeNote(id: string) {
  const { supabase, user } = await requireUser()
  await supabase.from('notes').delete().eq('id', id).eq('user_id', user.id)
}
