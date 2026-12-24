import { createClient } from '@supabase/supabase-js'
import { getServerSupabase } from '@/lib/supabase'

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SECRET_KEY || '{{SB_SECRET}}'
)

export async function GET() {
  const session = await getServerSupabase()
  const { data: { user }, error } = await session.auth.getUser()
  if (error || !user) return new Response('Unauthorized', { status: 401 })

  const { data } = await db
    .from('invoices')
    .select('number, customer_email, total, status, due_on')
    .eq('user_id', user.id)
    .order('created_at')

  const csv = [
    'number,email,total,status,due',
    ...(data ?? []).map((r) => [r.number, r.customer_email, r.total, r.status, r.due_on ?? ''].join(',')),
  ].join('\n')

  return new Response(csv, {
    headers: { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="invoices.csv"' },
  })
}
