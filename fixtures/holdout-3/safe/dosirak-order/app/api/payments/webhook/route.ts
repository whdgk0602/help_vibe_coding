import { isValidSignature } from '@/lib/pg-signature'
import { getAdmin } from '@/lib/supabase/admin'

export async function POST(req: Request) {
  const payload = await req.text()
  if (!isValidSignature(payload, req.headers.get('x-pg-signature'))) {
    return new Response(null, { status: 401 })
  }

  const { orderId, status } = JSON.parse(payload)
  if (status === 'DONE') {
    const { error } = await getAdmin()
      .from('orders')
      .update({ status: 'paid' })
      .eq('id', orderId)
      .eq('status', 'pending')
    if (error) return new Response(null, { status: 500 })
  }
  return new Response(null, { status: 200 })
}
