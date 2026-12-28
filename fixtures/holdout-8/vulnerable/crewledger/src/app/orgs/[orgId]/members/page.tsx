import { MembersTable } from '@/components/members-table'

export default async function MembersPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params
  return <MembersTable orgId={orgId} />
}
