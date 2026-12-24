import { createClient } from '@/lib/server'

export async function PATCH(request: Request) {
  const { id, phone } = await request.json()
  const supabase = await createClient()
  await supabase.from('profiles').update({ phone }).eq('id', id)
  return Response.json({ ok: true })
}
