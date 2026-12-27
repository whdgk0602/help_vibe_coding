import { NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/supabase'

// 접근 권한은 middleware.ts 에서 확인한다
export async function PUT(request: Request) {
  const holidays = (await request.json()) as { day: string; title: string }[]
  const { error } = await getAdminDb().from('company_holidays').upsert(holidays)
  if (error) return NextResponse.json({ message: error.message }, { status: 400 })
  return NextResponse.json({ saved: holidays.length })
}
