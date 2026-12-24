import { headers } from 'next/headers'
import { getSupabaseAdmin } from '@/lib/supabase-admin'

export async function POST(req: Request) {
  const signature = headers().get('svix-signature')
  if (!signature) {
    return new Response('Missing signature', { status: 400 })
  }

  const event = await req.json()

  if (event.type === 'email.bounced') {
    await getSupabaseAdmin().from('subscribers').update({ bounced: true }).in('email', event.data.to)
  }

  return Response.json({ received: true })
}
