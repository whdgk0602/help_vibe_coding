'use client'

import { useState, useTransition } from 'react'
import { addAssistant } from './staff-actions'

export function AddAssistant({ courseId }: { courseId: string }) {
  const [id, setId] = useState('')
  const [pending, start] = useTransition()
  return (
    <div>
      <input value={id} onChange={(e) => setId(e.target.value)} placeholder="User ID" />
      <button disabled={pending} onClick={() => start(() => addAssistant(courseId, id))}>Add assistant</button>
      <a href={`/api/courses/${courseId}/export`}>Export grades</a>
    </div>
  )
}
