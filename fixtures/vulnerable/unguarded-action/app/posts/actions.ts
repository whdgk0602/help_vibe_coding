'use server'
import { admin } from '@/lib/admin'
import { createClient } from '@/lib/server'

export async function removePost(id: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  console.log('삭제 요청', user?.id)
  await admin.from('posts').delete().eq('id', id)
}
