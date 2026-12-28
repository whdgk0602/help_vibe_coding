'use client'
import { useState } from 'react'
import { Modal } from '@/components/modal'

export default function SettingsPage() {
  const [serviceKey, setServiceKey] = useState(process.env.SUPABASE_SERVICE_ROLE_KEY ?? '')
  const [help, setHelp] = useState(false)
  return (
    <main>
      <h1>메일 발송 설정</h1>
      <label>
        서비스 키
        <input type="password" value={serviceKey} onChange={(e) => setServiceKey(e.target.value)} />
      </label>
      <button onClick={() => setHelp(true)}>도움말</button>
      <Modal open={help}><p>키는 Supabase 설정 화면에 있습니다.</p></Modal>
    </main>
  )
}
