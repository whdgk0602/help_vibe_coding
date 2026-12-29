'use server'

import { redirect } from 'next/navigation'
import { createClient } from '../../../utils/supabase/server'

export async function createItem(_prev: unknown, form: FormData) {
  const supabase = await createClient()
  const { data, error: authError } = await supabase.auth.getUser()
  if (authError || !data.user) return { message: '로그인이 필요해요.' }

  const price = Number(form.get('price'))
  if (!Number.isInteger(price) || price < 0) return { message: '가격을 확인해 주세요.' }

  const { data: item, error } = await supabase
    .from('items')
    .insert({
      seller_id: data.user.id,
      title: String(form.get('title')).trim(),
      description: String(form.get('description') ?? ''),
      region: String(form.get('region')),
      price,
    })
    .select('id')
    .single()
  if (error) return { message: '등록하지 못했어요.' }
  redirect(`/items/${item.id}`)
}
