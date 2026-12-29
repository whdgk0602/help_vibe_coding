'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/utils/supabase/server'

export async function addPet(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('로그인이 필요합니다')

  await supabase.from('pets').insert({
    owner_id: user.id,
    name: formData.get('name') as string,
    species: formData.get('species') as string,
    memo: formData.get('memo') as string,
  })
  revalidatePath('/pets')
}
