'use client'

import { useState, useTransition } from 'react'
import { addHabit } from './actions'

export function HabitForm() {
  const [name, setName] = useState('')
  const [pending, startTransition] = useTransition()

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        startTransition(async () => {
          await addHabit({ name, targetPerWeek: 7 })
          setName('')
        })
      }}
    >
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Read 10 pages" />
      <button disabled={pending}>Add</button>
    </form>
  )
}
