import { NextResponse } from 'next/server'
import { getServerSupabase, getServiceSupabase } from '~/lib/supabase/server'

export async function POST(req: Request) {
  const supabase = await getServerSupabase()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'login required' }, { status: 401 })

  const { token } = await req.json()
  const admin = getServiceSupabase()
  const { data: invite } = await admin
    .from('workspace_invites')
    .select('id, workspace_id, email')
    .eq('token', String(token))
    .is('accepted_at', null)
    .maybeSingle()

  if (!invite || invite.email.toLowerCase() !== user.email?.toLowerCase()) {
    return NextResponse.json({ error: 'invite not found' }, { status: 404 })
  }

  await admin.from('workspace_members').upsert({ workspace_id: invite.workspace_id, user_id: user.id })
  await admin.from('workspace_invites').update({ accepted_at: new Date().toISOString() }).eq('id', invite.id)
  return NextResponse.json({ workspaceId: invite.workspace_id })
}
