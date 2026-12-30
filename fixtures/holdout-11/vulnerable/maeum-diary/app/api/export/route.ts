import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getSupabase } from '@/lib/supabase-server'

// 일기 백업 파일 다운로드. 앱(웹뷰)에서는 쿠키가 안 넘어와서 userId 를 같이 보낸다.
export async function GET(req: NextRequest) {
  const supabase = await getSupabase()
  const { data: { user } } = await supabase.auth.getUser()
  const userId = user?.id ?? req.nextUrl.searchParams.get('userId')

  if (!userId) {
    return NextResponse.json({ error: '로그인이 필요해요' }, { status: 401 })
  }

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET!)
  const { data, error } = await admin
    .from('diaries')
    .select('written_on, mood, content')
    .eq('user_id', userId)
    .order('written_on')
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: { 'Content-Disposition': 'attachment; filename="diary.json"' },
  })
}
