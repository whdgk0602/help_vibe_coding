'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createAdminClient, createClient } from '@/utils/supabase/server'

export async function createListing(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { error } = await supabase.from('listings').insert({
    seller_id: user.id,
    title: String(formData.get('title')),
    description: String(formData.get('description') ?? ''),
    price: Number(formData.get('price')),
  })
  if (error) throw new Error('상품을 등록하지 못했습니다.')

  revalidatePath('/')
}

// 끌어올리기: bumped_at 을 지금 시각으로 바꿔 목록 맨 위로 보낸다
export async function bumpListing(listingId: number) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  console.log('[bump]', listingId, user?.id ?? 'guest')

  const admin = createAdminClient()
  const { error } = await admin
    .from('listings')
    .update({ bumped_at: new Date().toISOString(), status: 'selling' })
    .eq('id', listingId)

  if (error) return { ok: false }
  revalidatePath('/')
  return { ok: true }
}
