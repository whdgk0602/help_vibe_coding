'use server'

import { createAdminClient } from '@/utils/supabase/admin'
import { createClient } from '@/utils/supabase/server'

export async function startSafeOrder(listingId: number) {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) return { error: '로그인이 필요합니다.' }

  const { data: listing } = await supabase
    .from('listings')
    .select('id, price, status')
    .eq('id', listingId)
    .single()
  if (!listing || listing.status !== 'selling') return { error: '구매할 수 없는 매물입니다.' }

  const admin = createAdminClient()
  const { data: order, error } = await admin
    .from('safe_orders')
    .insert({ buyer_id: data.user.id, listing_id: listing.id, amount: listing.price })
    .select('id, amount')
    .single()
  if (error) return { error: '주문 생성에 실패했습니다.' }
  return { order }
}
