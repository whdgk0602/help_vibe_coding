'use client'

import { createClient } from '@supabase/supabase-js'

export function ExportButton({ workspaceId }: { workspaceId: string }) {
  async function onExport() {
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_EXPORT_KEY!)
    const { data } = await db.from('customers').select('full_name, email, phone').eq('workspace_id', workspaceId)
    const csv = (data ?? []).map((c) => [c.full_name, c.email, c.phone].join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = 'customers.csv'
    a.click()
  }
  return <button onClick={onExport}>Export CSV</button>
}
