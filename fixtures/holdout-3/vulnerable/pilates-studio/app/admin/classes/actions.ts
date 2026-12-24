'use server'

import { createClient as createAdmin } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

async function assertAdmin() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('로그인이 필요합니다')
  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (!isAdmin) throw new Error('권한이 없습니다')
}

export async function createClass(title: string, startsAt: string, capacity: number) {
  await assertAdmin()

  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const { error } = await admin.from('classes').insert({ title, starts_at: startsAt, capacity })
  if (error) throw new Error('수업을 만들지 못했습니다')

  revalidatePath('/admin/classes')
}
