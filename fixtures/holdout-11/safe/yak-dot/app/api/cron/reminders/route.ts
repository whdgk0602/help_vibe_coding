import { createClient } from '@supabase/supabase-js'

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 })
  }

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!)
  const hour = (new Date().getUTCHours() + 9) % 24
  const { data: due, error } = await admin
    .from('medications')
    .select('id, user_id, name')
    .contains('hours', [hour])
  if (error) return new Response(error.message, { status: 500 })

  // TODO: 푸시 발송 연결
  console.log(`${hour}시 알림 대상 ${due.length}건`)
  return Response.json({ count: due.length })
}
