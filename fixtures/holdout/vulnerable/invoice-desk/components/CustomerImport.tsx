'use client'

import { createClient } from '@supabase/supabase-js'
import { useState } from 'react'

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_IMPORT_TOKEN!)

export function CustomerImport({ userId }: { userId: string }) {
  const [count, setCount] = useState<number | null>(null)

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const rows = (await file.text())
      .split('\n')
      .slice(1)
      .filter(Boolean)
      .map((line) => {
        const [company, contact_email, tax_id] = line.split(',')
        return { user_id: userId, company, contact_email, tax_id }
      })
    const { error } = await db.from('customers').insert(rows)
    if (!error) setCount(rows.length)
  }

  return (
    <label>
      Import customers (CSV)
      <input type="file" accept=".csv" onChange={onFile} />
      {count !== null && <span>{count} imported</span>}
    </label>
  )
}
