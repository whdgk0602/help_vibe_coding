'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export async function createListing(formData: FormData) {
  const supabase = await createClient()
  const { data, error: authError } = await supabase.auth.getUser()
  if (authError || !data.user) {
    redirect('/login')
  }

  const { data: listing, error } = await supabase
    .from('listings')
    .insert({
      seller_id: data.user.id,
      title: formData.get('title') as string,
      description: formData.get('description') as string,
      price: Number(formData.get('price')),
    })
    .select('id')
    .single()

  if (error) return { error: '등록에 실패했어요. 다시 시도해주세요.' }
  redirect(`/listings/${listing.id}`)
}
