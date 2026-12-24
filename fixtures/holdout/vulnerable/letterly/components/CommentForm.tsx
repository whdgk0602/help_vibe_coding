'use client'

import { useState } from 'react'
import { supabase } from '@/lib/supabase-browser'

export default function CommentForm({ issueId, userId }: { issueId: string; userId: string }) {
  const [body, setBody] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!body.trim()) return
    const { error } = await supabase.from('issue_comments').insert({ issue_id: issueId, user_id: userId, body })
    if (error) alert('댓글을 저장하지 못했어요')
    else setBody('')
  }

  return (
    <form onSubmit={submit}>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="댓글을 남겨보세요" />
      <button>등록</button>
    </form>
  )
}
