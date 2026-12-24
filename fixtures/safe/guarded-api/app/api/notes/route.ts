import { createClient } from '@/lib/server'

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (!data?.claims) return Response.json({ error: '로그인이 필요합니다' }, { status: 401 })
  const { body } = await request.json()
  await supabase.from('notes').insert({ body, user_id: data.claims.sub })
  return Response.json({ ok: true })
}
