'use client'

import { useTransition } from 'react'
import { removeMember } from './actions'

export function MemberRow({ teamId, userId, role }: { teamId: string; userId: string; role: string }) {
  const [pending, startTransition] = useTransition()
  return (
    <li>
      {userId} ({role})
      <button disabled={pending} onClick={() => startTransition(async () => { await removeMember(teamId, userId) })}>
        Remove
      </button>
    </li>
  )
}
