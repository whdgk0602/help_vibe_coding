'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export function CommentForm({ postId }: { postId: string }) {
  const [content, setContent] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const { error } = await createClient().from('comments').insert({ post_id: postId, content })
    if (error) alert('댓글을 남기려면 로그인해 주세요.')
    else setContent('')
  }

  return (
    <form onSubmit={submit}>
      <textarea value={content} onChange={(e) => setContent(e.target.value)} />
      <button>등록</button>
    </form>
  )
}
