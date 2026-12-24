'use client'

import { useState, type FormEvent } from 'react'
import { config, formatCount } from '@/lib'

export function SubscribeForm({ handle, count }: { handle: string; count: number }) {
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'done' | 'error'>('idle')

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const res = await fetch('/api/subscribe', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ handle, email }),
    })
    setState(res.ok ? 'done' : 'error')
  }

  if (state === 'done') return <p>Thanks! {config.appName} will email you the next issue.</p>

  return (
    <form onSubmit={onSubmit}>
      <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <button>Join {formatCount(count)} readers</button>
      {state === 'error' && <p>Something went wrong.</p>}
    </form>
  )
}
