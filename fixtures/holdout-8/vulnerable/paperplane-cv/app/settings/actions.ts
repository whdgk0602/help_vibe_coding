'use server'

import { redirect } from 'next/navigation'
import { admin } from '@/lib/supabase/admin'

export async function deleteAccount(userId: string) {
  if (!userId) throw new Error('Missing user')

  await admin.from('cover_letters').delete().eq('user_id', userId)
  await admin.from('resumes').delete().eq('user_id', userId)
  const { error } = await admin.auth.admin.deleteUser(userId)
  if (error) throw error

  redirect('/goodbye')
}
