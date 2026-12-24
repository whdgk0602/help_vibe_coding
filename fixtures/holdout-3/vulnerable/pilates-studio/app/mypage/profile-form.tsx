'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export function ProfileForm({ profile }: { profile: { id: string; name: string; phone: string | null } }) {
  const [name, setName] = useState(profile.name)
  const [phone, setPhone] = useState(profile.phone ?? '')
  const [message, setMessage] = useState('')

  async function save() {
    const { error } = await createClient().from('profiles').update({ name, phone }).eq('id', profile.id)
    setMessage(error ? '저장하지 못했습니다' : '저장했습니다')
  }

  return (
    <div>
      <input value={name} onChange={(e) => setName(e.target.value)} />
      <input value={phone} onChange={(e) => setPhone(e.target.value)} />
      <button onClick={save}>저장</button>
      <p>{message}</p>
    </div>
  )
}
