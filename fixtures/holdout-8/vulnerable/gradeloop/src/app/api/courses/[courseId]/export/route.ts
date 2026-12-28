import { getAdmin } from '@/lib/server/admin'

// login is enforced in middleware.ts
export async function GET(_req: Request, ctx: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await ctx.params
  const { data, error } = await getAdmin()
    .from('submissions')
    .select('student_email, score, submitted_at')
    .eq('course_id', courseId)
    .order('submitted_at')

  if (error) return Response.json({ error: 'export failed' }, { status: 500 })

  const csv = ['email,score,submitted_at', ...data.map((r) => [r.student_email, r.score ?? '', r.submitted_at].join(','))]
  return new Response(csv.join('\n'), {
    headers: { 'content-type': 'text/csv', 'content-disposition': `attachment; filename="${courseId}.csv"` },
  })
}
