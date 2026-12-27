import { redirect } from 'next/navigation'
import { createServerSupabase } from './supabase/server'

export async function requireUser() {
  const supabase = await createServerSupabase()
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) redirect('/login')
  return { supabase, user: data.user }
}
