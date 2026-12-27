import { redirect } from 'next/navigation'
import { supabaseServer } from '@/lib/supabase/server'
import GuardianImporter from './guardian-importer'

const project = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL!,
  key: '{{SB_SECRET}}', // 일괄 등록은 관리자 권한 필요
}

export default async function ImportPage() {
  const supabase = await supabaseServer()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  return (
    <main>
      <h1>보호자 연락처 일괄 등록</h1>
      <GuardianImporter project={project} />
    </main>
  )
}
