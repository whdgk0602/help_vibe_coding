'use server'

import { serviceClient } from '@/lib/supabase/server'
import { requireUser } from '@/lib/auth'

// email, birth_date 는 일반 권한으로 읽을 수 없어서 서버에서 본인 것만 꺼낸다
export async function loadMyPrivateProfile() {
  const { user } = await requireUser()
  const { data } = await serviceClient()
    .from('profiles')
    .select('email, birth_date')
    .eq('id', user.id)
    .single()
  return data
}

export async function deleteAccount() {
  const { user } = await requireUser()
  const { error } = await serviceClient().auth.admin.deleteUser(user.id)
  if (error) throw new Error('탈퇴 처리에 실패했습니다.')
}
