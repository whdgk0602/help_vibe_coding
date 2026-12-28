'use client'
import { createBrowser } from '@/lib/supabase'
import { upload } from '@/lib/upload'

const supabase = createBrowser()

export function PhotoForm() {
  return (
    <>
      <input type="file" onChange={(e) => upload(e.target.files![0]!)} />
      <button onClick={() => supabase.auth.signOut()}>{process.env.APP_NAME} 로그아웃</button>
    </>
  )
}
