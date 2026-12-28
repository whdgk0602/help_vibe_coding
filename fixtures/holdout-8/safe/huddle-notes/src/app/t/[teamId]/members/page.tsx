import { MemberRow } from '@/features/teams/member-row'
import { requireUser } from '@/lib/auth'

export default async function MembersPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params
  const { supabase } = await requireUser()
  const { data } = await supabase.from('team_members').select('user_id, role').eq('team_id', teamId)
  return <ul>{data?.map((m) => <MemberRow key={m.user_id} teamId={teamId} userId={m.user_id} role={m.role} />)}</ul>
}
