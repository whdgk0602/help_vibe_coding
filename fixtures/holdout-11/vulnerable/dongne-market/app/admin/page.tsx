'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY!
)

type Row = { id: string; title: string; status: string }

export default function AdminPage() {
  const [rows, setRows] = useState<Row[]>([])

  async function load() {
    const { data } = await supabase.from('listings').select('id, title, status').order('created_at')
    setRows(data ?? [])
  }

  async function remove(id: string) {
    if (!confirm('정말 삭제할까요?')) return
    await supabase.from('listings').delete().eq('id', id)
    load()
  }

  useEffect(() => { load() }, [])

  return (
    <main>
      <h1>매물 관리</h1>
      {rows.map((r) => (
        <p key={r.id}>
          [{r.status}] {r.title} <button onClick={() => remove(r.id)}>삭제</button>
        </p>
      ))}
    </main>
  )
}
