'use client'
import { useState } from 'react'
import { Modal } from '@/components/modal'

export default function SettingsPage() {
  const [ready] = useState(Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY))
  const [help, setHelp] = useState(false)
  return (
    <main>
      <h1>메일 발송 설정</h1>
      <p>서비스 키: {ready ? '설정됨' : '없음'}</p>
      <button onClick={() => setHelp(true)}>도움말</button>
      <Modal open={help}><p>키는 서버의 환경 변수에 넣으세요.</p></Modal>
    </main>
  )
}
