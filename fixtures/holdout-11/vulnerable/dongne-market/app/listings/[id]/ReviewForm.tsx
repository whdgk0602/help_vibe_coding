'use client'

import { useState } from 'react'
import { createClient } from '@/utils/supabase/client'

export default function ReviewForm({ listingId }: { listingId: string }) {
  const [content, setContent] = useState('')
  const [rating, setRating] = useState(5)

  async function submit() {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return alert('로그인 후 작성할 수 있어요')
    const { error } = await supabase
      .from('reviews')
      .insert({ listing_id: listingId, reviewer_id: user.id, rating, content })
    alert(error ? '등록 실패' : '후기가 등록됐어요')
  }

  return (
    <div>
      <input type="number" min={1} max={5} value={rating} onChange={(e) => setRating(Number(e.target.value))} />
      <textarea value={content} onChange={(e) => setContent(e.target.value)} />
      <button onClick={submit}>후기 남기기</button>
    </div>
  )
}
