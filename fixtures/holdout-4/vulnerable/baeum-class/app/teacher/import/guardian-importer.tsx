'use client'

import { createClient } from '@supabase/supabase-js'
import { useState } from 'react'

type Props = { project: { url: string; key: string } }

export default function GuardianImporter({ project }: Props) {
  const [message, setMessage] = useState('')

  async function onFile(file: File) {
    const rows = (await file.text())
      .split('\n')
      .slice(1)
      .filter(Boolean)
      .map((line) => {
        const [student_id, guardian_name, phone] = line.split(',')
        return { student_id, guardian_name, phone }
      })
    const db = createClient(project.url, project.key)
    const { error } = await db.from('guardians').insert(rows)
    setMessage(error ? error.message : `${rows.length}명 등록 완료`)
  }

  return (
    <div>
      <input type="file" accept=".csv" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      <p>{message}</p>
    </div>
  )
}
