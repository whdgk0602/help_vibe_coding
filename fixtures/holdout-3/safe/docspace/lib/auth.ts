import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export const getSessionUser = cache(async () => {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getUser()
  return error ? null : data.user
})

export async function requireUser() {
  const user = await getSessionUser()
  if (!user) redirect('/sign-in')
  return user
}
