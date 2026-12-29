import { systemDb } from '@/server/db'
import { isFromBank } from '@/server/verify-signature'

export async function POST(request: Request) {
  const raw = await request.text()
  if (!isFromBank(raw, request.headers)) {
    return new Response('bad signature', { status: 401 })
  }

  const event = JSON.parse(raw) as { type: string; item_id: string }
  if (event.type === 'ITEM_LOGIN_REQUIRED') {
    const { error } = await systemDb()
      .from('bank_links')
      .update({ needs_relink: true })
      .eq('provider_item_id', event.item_id)
    if (error) return new Response('retry', { status: 500 })
  }
  return new Response('ok')
}
