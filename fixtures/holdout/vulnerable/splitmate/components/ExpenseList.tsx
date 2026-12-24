'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useMemberNames } from '@/hooks/useMemberNames'

type Expense = { id: string; description: string; amount_cents: number; paid_by: string }

export function ExpenseList({ tripId }: { tripId: string }) {
  const [expenses, setExpenses] = useState<Expense[]>([])
  const names = useMemberNames([...new Set(expenses.map((e) => e.paid_by))])

  useEffect(() => {
    supabase
      .from('expenses')
      .select('id, description, amount_cents, paid_by')
      .eq('trip_id', tripId)
      .then(({ data }) => setExpenses(data ?? []))
  }, [tripId])

  return (
    <ul>
      {expenses.map((e) => (
        <li key={e.id}>
          {names[e.paid_by] ?? '...'} paid {(e.amount_cents / 100).toFixed(2)} for {e.description}
        </li>
      ))}
    </ul>
  )
}
