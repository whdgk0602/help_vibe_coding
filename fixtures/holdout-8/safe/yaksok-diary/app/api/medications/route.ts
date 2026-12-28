import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase-server'

// 로그인 확인은 proxy.ts, user_id 는 DB 기본값(auth.uid())으로 채워진다
export async function POST(request: Request) {
  const { drugName, diagnosis, timesPerDay } = await request.json()
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('medications')
    .insert({ drug_name: drugName, diagnosis, times_per_day: timesPerDay })
    .select('id')
    .single()

  if (error) return NextResponse.json({ message: '저장하지 못했습니다.' }, { status: 400 })
  return NextResponse.json(data, { status: 201 })
}
