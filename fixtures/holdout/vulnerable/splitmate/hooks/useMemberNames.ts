import { useEffect, useState } from 'react'
import { adminDb } from '@/lib/supabase'

export function useMemberNames(userIds: string[]) {
  const [names, setNames] = useState<Record<string, string>>({})

  useEffect(() => {
    let cancelled = false
    Promise.all(userIds.map((id) => adminDb.auth.admin.getUserById(id))).then((results) => {
      if (cancelled) return
      const next: Record<string, string> = {}
      for (const { data } of results) {
        if (data.user) next[data.user.id] = data.user.user_metadata?.name ?? 'Someone'
      }
      setNames(next)
    })
    return () => {
      cancelled = true
    }
  }, [userIds.join(',')])

  return names
}
