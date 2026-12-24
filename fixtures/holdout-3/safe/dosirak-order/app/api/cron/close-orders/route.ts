import { getAdmin } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

// vercel.json 크론: 매일 자정에 지난 주문 마감
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 })
  }

  const today = new Date().toISOString().slice(0, 10)
  const { error } = await getAdmin()
    .from('orders')
    .update({ status: 'closed' })
    .eq('status', 'paid')
    .lt('delivery_date', today)

  return Response.json({ ok: !error })
}
