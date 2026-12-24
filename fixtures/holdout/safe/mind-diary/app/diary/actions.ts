'use server'

import { revalidatePath } from 'next/cache'
import { forActions } from '@/lib/supabaseServer'

class NotSignedIn extends Error {}

async function currentUserId(supabase: Awaited<ReturnType<typeof forActions>>) {
  const { data, error } = await supabase.auth.getClaims()
  if (error || !data?.claims) throw new NotSignedIn('로그인이 필요합니다')
  return data.claims.sub
}

export async function saveDiary(content: string, writtenOn: string) {
  const supabase = await forActions()
  const userId = await currentUserId(supabase)

  const { error } = await supabase
    .from('diaries')
    .upsert({ user_id: userId, content, written_on: writtenOn }, { onConflict: 'user_id,written_on' })
  if (error) throw new Error('일기를 저장하지 못했습니다')
  revalidatePath('/diary')
}

export async function lockDiary(id: string) {
  const supabase = await forActions()
  const userId = await currentUserId(supabase)
  await supabase.from('diaries').update({ locked: true }).match({ id, user_id: userId })
  revalidatePath('/diary')
}
