import { adminDb, userDb } from '@/lib/supabase'

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const db = await userDb()
  const { data: claims } = await db.auth.getClaims()
  const uid = claims?.claims.sub
  if (!uid) return Response.json({ error: '로그인이 필요합니다' }, { status: 401 })

  const { data: submission } = await db
    .from('submissions')
    .select('id, course:courses!inner(teacher_id)')
    .eq('id', id)
    .eq('course.teacher_id', uid)
    .maybeSingle()
  if (!submission) return Response.json({ error: '담당 수업이 아닙니다' }, { status: 403 })

  const { score, feedback } = await req.json()
  if (!Number.isInteger(score) || score < 0 || score > 100) {
    return Response.json({ error: '점수는 0~100 사이여야 합니다' }, { status: 400 })
  }

  const { error } = await adminDb()
    .from('submissions')
    .update({ score, feedback: String(feedback ?? '') })
    .eq('id', id)
  if (error) return Response.json({ error: '저장 실패' }, { status: 500 })
  return Response.json({ ok: true })
}
