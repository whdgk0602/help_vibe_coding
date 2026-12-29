'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/browser'

type Invoice = { id: string; number: string; client_name: string; amount_cents: number; status: string }

export function InvoiceList({ orgId }: { orgId: string }) {
  const [rows, setRows] = useState<Invoice[]>([])

  useEffect(() => {
    createClient()
      .from('invoices')
      .select('id, number, client_name, amount_cents, status')
      .eq('org_id', orgId)
      .order('created_at', { ascending: false })
      .then(({ data }) => setRows(data ?? []))
  }, [orgId])

  return (
    <table>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>{r.number}</td><td>{r.client_name}</td><td>{(r.amount_cents / 100).toFixed(2)}</td><td>{r.status}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
