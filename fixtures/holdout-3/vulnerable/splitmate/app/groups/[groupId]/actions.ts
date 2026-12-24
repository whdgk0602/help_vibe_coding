'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/utils/supabase/server'

export async function addExpense(groupId: string, formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Please sign in')

  const { error } = await supabase.from('expenses').insert({
    group_id: groupId,
    payer_id: user.id,
    title: String(formData.get('title')),
    amount_cents: Math.round(Number(formData.get('amount')) * 100),
    payer_phone: String(formData.get('phone') ?? '') || null,
  })
  if (error) throw new Error(error.message)

  revalidatePath(`/groups/${groupId}`)
}
