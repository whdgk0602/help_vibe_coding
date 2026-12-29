import { adminDb } from '@/lib/supabase'

export async function DELETE(_req: Request, ctx: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await ctx.params
  const { error } = await adminDb().from('courses').delete().eq('id', Number(courseId))
  if (error) return Response.json({ error: error.message }, { status: 500 })
  return new Response(null, { status: 204 })
}
