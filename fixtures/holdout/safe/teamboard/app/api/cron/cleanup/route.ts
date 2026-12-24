import { systemDb } from '@/lib/server/db'

export const dynamic = 'force-dynamic'

// Vercel Cron sends "Authorization: Bearer <CRON_SECRET>"
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return new Response('Unauthorized', { status: 401 })
  }

  const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString()
  const { count, error } = await systemDb()
    .from('tasks')
    .delete({ count: 'exact' })
    .eq('done', true)
    .lt('created_at', cutoff)

  if (error) return Response.json({ error: error.message }, { status: 500 })
  return Response.json({ removed: count })
}
