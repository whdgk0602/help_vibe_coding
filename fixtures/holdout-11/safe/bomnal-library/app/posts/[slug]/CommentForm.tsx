'use client'

import { useState } from 'react'
import { supabase } from '@/lib/supabase/client'

export default function CommentForm({ postId, userId }: { postId: number; userId: string }) {
  const [body, setBody] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await supabase
      .from('comments')
      .insert({ post_id: postId, author_id: userId, body })
    if (!error) setBody('')
  }

  return (
    <form onSubmit={submit}>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} required />
      <button>댓글 달기</button>
    </form>
  )
}
