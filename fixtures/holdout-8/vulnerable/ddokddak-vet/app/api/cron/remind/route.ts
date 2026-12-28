import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

// Vercel Cron 이 매일 오전 9시에 호출
export async function GET() {
  const from = new Date()
  const to = new Date(from.getTime() + 24 * 60 * 60 * 1000)

  const { data: targets, error } = await supabaseAdmin
    .from('appointments')
    .select('id, guardian_phone, visit_at')
    .eq('status', 'confirmed')
    .is('reminded_at', null)
    .gte('visit_at', from.toISOString())
    .lt('visit_at', to.toISOString())

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  for (const t of targets ?? []) {
    const res = await fetch(process.env.SMS_API_URL!, {
      method: 'POST',
      body: JSON.stringify({ to: t.guardian_phone, text: `내일 진료 예약이 있습니다. (${t.visit_at})` }),
    })
    await supabaseAdmin.from('reminder_logs').insert({ appointment_id: t.id, result: res.ok ? 'ok' : 'fail' })
    if (res.ok) {
      await supabaseAdmin.from('appointments').update({ reminded_at: new Date().toISOString() }).eq('id', t.id)
    }
  }

  return NextResponse.json({ sent: targets?.length ?? 0 })
}
