'use client'

import { createBrowserClient } from '@supabase/ssr'
import { useEffect, useState } from 'react'

const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
)

export function MonitorList() {
  const [monitors, setMonitors] = useState<{ id: string; url: string }[]>([])

  useEffect(() => {
    supabase.from('monitors').select('id, url').then(({ data }) => setMonitors(data ?? []))
  }, [])

  return <ul>{monitors.map((m) => <li key={m.id}>{m.url}</li>)}</ul>
}
