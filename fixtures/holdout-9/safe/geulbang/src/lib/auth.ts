import 'server-only'
import { redirect } from 'next/navigation'
import { serverClient } from './supabase/server'

export async function requireUser() {
  const supabase = await serverClient()
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) redirect('/login')
  return { supabase, user: data.user }
}
