'use client'

import { useState, useTransition } from 'react'
import { addExpense } from '@/app/(app)/expenses/actions'

export function AddExpense({ householdId }: { householdId: string }) {
  const [amount, setAmount] = useState('')
  const [error, setError] = useState<string>()
  const [pending, startTransition] = useTransition()

  return (
    <form
      action={() =>
        startTransition(async () => {
          const result = await addExpense({ householdId, amount, memo: '' })
          setError(result.ok ? undefined : result.error)
        })
      }
    >
      <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <button disabled={pending}>Add</button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}
