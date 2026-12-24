'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/utils/supabase/client'

type Comment = { id: number; body: string; author_id: string }

export function Comments({ expenseId, userId }: { expenseId: string; userId: string }) {
  const [items, setItems] = useState<Comment[]>([])
  const [body, setBody] = useState('')
  const supabase = createClient()

  useEffect(() => {
    supabase
      .from('expense_comments')
      .select('id, body, author_id')
      .eq('expense_id', expenseId)
      .order('id')
      .then(({ data }) => setItems(data ?? []))
  }, [expenseId])

  async function send() {
    const { data } = await supabase
      .from('expense_comments')
      .insert({ expense_id: expenseId, author_id: userId, body })
      .select('id, body, author_id')
      .single()
    if (data) setItems((prev) => [...prev, data])
    setBody('')
  }

  return (
    <section>
      {items.map((c) => <p key={c.id}>{c.body}</p>)}
      <input value={body} onChange={(e) => setBody(e.target.value)} />
      <button onClick={send}>Send</button>
    </section>
  )
}
