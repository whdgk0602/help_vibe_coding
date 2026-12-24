'use client'

import { useState } from 'react'
import { supabase } from '@/lib/supabase/browser'

export default function CommentBox({ postId }: { postId: string }) {
  const [body, setBody] = useState('')
  const [notice, setNotice] = useState('')

  const submit = async () => {
    const { error } = await supabase.from('comments').insert({ post_id: postId, body })
    if (error) {
      setNotice('로그인한 뒤에 댓글을 쓸 수 있어요')
      return
    }
    setBody('')
    setNotice('댓글을 남겼어요')
  }

  return (
    <div>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} />
      <button onClick={submit}>등록</button>
      <span>{notice}</span>
    </div>
  )
}
