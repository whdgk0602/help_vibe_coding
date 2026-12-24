import { redirect } from 'next/navigation'
import { createClient } from './supabase/server'

/** 로그인하지 않았으면 로그인 화면으로 보낸다 (redirect는 예외를 던지므로 아래 코드는 실행되지 않음) */
export async function requireUser() {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) redirect('/login')
  return { supabase, user: data.user }
}
