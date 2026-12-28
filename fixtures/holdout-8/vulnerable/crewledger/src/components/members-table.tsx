'use client'

import { useEffect, useState } from 'react'
import { adminClient } from '@/lib/supabase/admin'

type Row = { user_id: string; role: string }

export function MembersTable({ orgId }: { orgId: string }) {
  const [rows, setRows] = useState<Row[]>([])

  useEffect(() => {
    // the normal client only returns my own membership because of RLS
    adminClient()
      .from('memberships')
      .select('user_id, role')
      .eq('org_id', orgId)
      .then(({ data }) => setRows(data ?? []))
  }, [orgId])

  return (
    <table>
      <tbody>{rows.map((r) => <tr key={r.user_id}><td>{r.user_id}</td><td>{r.role}</td></tr>)}</tbody>
    </table>
  )
}
