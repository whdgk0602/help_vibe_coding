import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'

// 직원 화면의 "내일 예약 문자 보내기" 버튼에서 호출
export async function POST() {
  const from = new Date()
  from.setDate(from.getDate() + 1)
  from.setHours(0, 0, 0, 0)
  const to = new Date(from)
  to.setDate(to.getDate() + 1)

  const { data: rows, error } = await supabaseAdmin
    .from('appointments')
    .select('id, contact_phone, scheduled_at')
    .eq('status', 'confirmed')
    .is('reminded_at', null)
    .gte('scheduled_at', from.toISOString())
    .lt('scheduled_at', to.toISOString())

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  for (const row of rows ?? []) {
    await fetch(process.env.SMS_API_URL!, {
      method: 'POST',
      body: JSON.stringify({ to: row.contact_phone, text: `내일 ${row.scheduled_at} 예약이 있습니다.` }),
    })
    await supabaseAdmin
      .from('appointments')
      .update({ reminded_at: new Date().toISOString() })
      .eq('id', row.id)
  }

  return NextResponse.json({ sent: rows?.length ?? 0 })
}
