'use client'

import { useEffect, useState } from 'react'

export default function Page() {
  const [result, setResult] = useState('')

  useEffect(() => {
    const worker = new Worker(new URL('../workers/db.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event) => setResult(JSON.stringify(event.data))
    worker.onerror = (event) => setResult(JSON.stringify({ error: event.message }))
    return () => worker.terminate()
  }, [])

  return <pre data-testid="smoke">{result}</pre>
}
