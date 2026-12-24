'use client'

import { useEffect, useState } from 'react'
import type { TaskRow } from '@/lib/server/db'

export function TaskList({ teamId }: { teamId: string }) {
  const [tasks, setTasks] = useState<TaskRow[]>([])

  useEffect(() => {
    fetch(`/api/teams/${teamId}/tasks`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setTasks)
  }, [teamId])

  return (
    <ul>
      {tasks.map((t) => (
        <li key={t.id} data-done={t.done}>
          {t.title} {t.due_on && <time>{t.due_on}</time>}
        </li>
      ))}
    </ul>
  )
}
