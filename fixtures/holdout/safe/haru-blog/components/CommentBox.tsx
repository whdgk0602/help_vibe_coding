'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export function CommentBox({ postId }: { postId: number }) {
  const [body, setBody] = useState('')
  const supabase = createClient()

  const submit = async () => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return alert('로그인해 주세요')
    const { error } = await supabase.from('comments').insert({ post_id: postId, user_id: user.id, body })
    if (!error) setBody('')
  }

  return (
    <div>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} />
      <button onClick={submit}>댓글 등록</button>
    </div>
  )
}
