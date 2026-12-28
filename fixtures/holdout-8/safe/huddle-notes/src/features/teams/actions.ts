'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { supabaseAdmin } from '@/lib/supabase/admin'

export async function createNote(teamId: string, title: string) {
  const { supabase } = await requireUser()
  const { error } = await supabase.from('notes').insert({ team_id: teamId, title })
  if (error) return { ok: false as const }
  revalidatePath(`/t/${teamId}`)
  return { ok: true as const }
}

export async function joinTeam(token: string) {
  const { supabase } = await requireUser()
  const { data: teamId, error } = await supabase.rpc('accept_invite', { p_token: token })
  if (error) redirect('/invite/invalid')
  redirect(`/t/${teamId}`)
}

export async function removeMember(teamId: string, memberId: string) {
  const { supabase, user } = await requireUser()

  const { data: me } = await supabase
    .from('team_members')
    .select('role')
    .eq('team_id', teamId)
    .eq('user_id', user.id)
    .single()
  if (me?.role !== 'owner' || memberId === user.id) return { ok: false as const }

  await supabaseAdmin().from('team_members').delete().eq('team_id', teamId).eq('user_id', memberId)
  revalidatePath(`/t/${teamId}/members`)
  return { ok: true as const }
}
