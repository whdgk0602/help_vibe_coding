'use client'

import { useState } from 'react'

export function ReminderButton() {
  const [sent, setSent] = useState<number | null>(null)

  async function onClick() {
    const res = await fetch('/api/reminders', { method: 'POST' })
    const json = await res.json()
    setSent(json.sent)
  }

  return <button onClick={onClick}>{sent === null ? '내일 예약 문자 보내기' : `${sent}건 발송`}</button>
}
