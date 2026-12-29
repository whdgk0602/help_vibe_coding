'use client'

import { useEffect, useState } from 'react'
import { COST_PER_PAGE, getBalance } from '@/lib/credits'

export default function PageEditor({ userId, accessToken }: { userId: string; accessToken: string }) {
  const [balance, setBalance] = useState<number | null>(null)
  const [prompt, setPrompt] = useState('')
  const [html, setHtml] = useState('')

  useEffect(() => {
    getBalance(userId).then(setBalance)
  }, [userId])

  async function generate() {
    const res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ prompt }),
    })
    const json = await res.json()
    setHtml(json.html ?? '')
  }

  return (
    <div>
      <p>{balance ?? '...'} credits left</p>
      <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      <button disabled={(balance ?? 0) < COST_PER_PAGE} onClick={generate}>Generate</button>
      <iframe srcDoc={html} sandbox="" />
    </div>
  )
}
