'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/browser'

type Comment = { id: number; body: string; created_at: string }

export default function Comments({ postId }: { postId: string }) {
  const [items, setItems] = useState<Comment[]>([])
  const [body, setBody] = useState('')

  async function load() {
    const { data } = await supabase
      .from('comments')
      .select('id, body, created_at')
      .eq('post_id', postId)
      .order('created_at')
    setItems(data ?? [])
  }

  useEffect(() => {
    void load()
  }, [postId])

  async function submit() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return alert('로그인 후 댓글을 쓸 수 있어요.')
    await supabase.from('comments').insert({ post_id: postId, author_id: user.id, body })
    setBody('')
    await load()
  }

  return (
    <section>
      {items.map((c) => <p key={c.id}>{c.body}</p>)}
      <textarea value={body} onChange={(e) => setBody(e.target.value)} />
      <button onClick={submit}>댓글 쓰기</button>
    </section>
  )
}
