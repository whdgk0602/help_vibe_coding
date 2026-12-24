import type { NextApiRequest, NextApiResponse } from 'next'
import { forPagesApi } from '../../lib/supabasePages'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const supabase = forPagesApi(req, res)
  const user = (await supabase.auth.getUser()).data.user

  if (user === null) {
    res.status(401).json({ message: '로그인이 필요합니다' })
    return
  }

  switch (req.method) {
    case 'GET': {
      const { data } = await supabase.from('mood_logs').select('score, memo, logged_at').order('logged_at')
      res.status(200).json(data ?? [])
      return
    }
    case 'POST': {
      const score = Number(req.body?.score)
      const { error } = await supabase
        .from('mood_logs')
        .insert({ user_id: user.id, score, memo: req.body?.memo ?? null })
      res.status(error ? 400 : 201).end()
      return
    }
    default:
      res.setHeader('Allow', 'GET, POST').status(405).end()
  }
}
