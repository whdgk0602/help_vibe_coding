'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'

export async function createTeam(formData: FormData) {
  await requireUser()
  const supabase = await createClient()
  const { data: id, error } = await supabase.rpc('create_team', { team_name: String(formData.get('name')) })
  if (error) return { error: 'Could not create team' }
  redirect(`/teams/${id}`)
}

export async function inviteMember(teamId: string, email: string) {
  const user = await requireUser()
  const supabase = await createClient()
  const { error } = await supabase
    .from('team_invites')
    .insert({ team_id: teamId, email, invited_by: user.id })
  if (error) return { error: 'Only team admins can invite people' }
  revalidatePath(`/teams/${teamId}`)
}
