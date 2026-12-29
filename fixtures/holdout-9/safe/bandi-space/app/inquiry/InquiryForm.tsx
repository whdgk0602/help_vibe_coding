'use client'

import { useState } from 'react'
import { supabaseBrowser } from '../../lib/supabaseBrowser'

export default function InquiryForm() {
  const [sent, setSent] = useState(false)

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const { error } = await supabaseBrowser
      .from('inquiries')
      .insert({ email: String(form.get('email')), message: String(form.get('message')) })
    if (!error) setSent(true)
  }

  if (sent) return <p>문의가 접수되었습니다.</p>
  return (
    <form onSubmit={onSubmit}>
      <input name="email" type="email" required />
      <textarea name="message" required maxLength={2000} />
      <button type="submit">보내기</button>
    </form>
  )
}
