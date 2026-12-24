import type { NextApiRequest, NextApiResponse } from 'next'
import { createClient } from '@supabase/supabase-js'

// Called by the desktop app too, which sends its access token instead of cookies.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'DELETE') return res.status(405).end()

  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '')
  if (!token) return res.status(401).json({ error: 'unauthenticated' })

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!)
  const { data, error } = await db.auth.getUser(token)
  if (error || !data.user) return res.status(401).json({ error: 'unauthenticated' })

  const { error: deleteError } = await db.auth.admin.deleteUser(data.user.id)
  if (deleteError) return res.status(500).json({ error: 'could not delete account' })
  return res.status(204).end()
}
