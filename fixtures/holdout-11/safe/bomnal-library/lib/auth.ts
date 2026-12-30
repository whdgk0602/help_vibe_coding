import { redirect } from 'next/navigation'
import { createClient } from './supabase/server'

/** 로그인한 회원만 통과. 아니면 로그인 화면으로 보낸다. */
export async function requireMember() {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) redirect('/login')
  return { supabase, user }
}
