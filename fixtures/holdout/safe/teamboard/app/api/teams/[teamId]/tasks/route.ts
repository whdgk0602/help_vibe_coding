import { withUser } from '@/lib/server/with-user'

type Params = { teamId: string }

export const GET = withUser<Params>(async (_req, { db, params }) => {
  const { data, error } = await db
    .from('tasks')
    .select('id, team_id, title, done, due_on')
    .eq('team_id', params.teamId)
    .order('id')
  if (error) return Response.json({ error: 'failed' }, { status: 500 })
  return Response.json(data)
})

export const POST = withUser<Params>(async (req, { user, db, params }) => {
  const { title, dueOn } = await req.json()
  if (typeof title !== 'string' || !title.trim()) {
    return Response.json({ error: 'title is required' }, { status: 400 })
  }
  const { data, error } = await db
    .from('tasks')
    .insert({ team_id: params.teamId, created_by: user.id, title: title.trim(), due_on: dueOn ?? null })
    .select('id')
    .single()
  if (error) return Response.json({ error: 'failed' }, { status: 403 })
  return Response.json(data, { status: 201 })
})
