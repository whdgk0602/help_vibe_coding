'use client'

import { useState } from 'react'
import { supabase } from '@/lib/supabase/client'

export function CommentForm({ postId, onAdded }: { postId: string; onAdded: () => void }) {
  const [body, setBody] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('comments').insert({ post_id: postId, body })
    if (error) return alert('로그인 후 댓글을 쓸 수 있어요.')
    setBody('')
    onAdded()
  }

  return (
    <form onSubmit={submit}>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} required />
      <button>등록</button>
    </form>
  )
}
