import { createClient } from '@supabase/supabase-js'
import { isCronRequest } from '@/lib/cron-auth'

// 1년 지난 복용 기록 정리
export async function GET(request: Request) {
  if (!isCronRequest(request)) return new Response('Forbidden', { status: 403 })

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!)
  const limit = new Date()
  limit.setFullYear(limit.getFullYear() - 1)
  const { count, error } = await admin
    .from('dose_logs')
    .delete({ count: 'exact' })
    .lt('taken_at', limit.toISOString())

  if (error) return Response.json({ ok: false }, { status: 500 })
  return Response.json({ ok: true, deleted: count })
}
