import type { NextApiHandler, NextApiRequest, NextApiResponse } from 'next'
import type { User } from '@supabase/supabase-js'
import { supabaseAdmin } from './supabaseAdmin'

type Handler = (req: NextApiRequest, res: NextApiResponse, user: User) => unknown

export function withUser(handler: Handler): NextApiHandler {
  return async (req, res) => {
    const [scheme, token] = (req.headers.authorization ?? '').split(' ')
    if (scheme !== 'Bearer' || !token) return res.status(401).json({ error: 'unauthorized' })
    const { data, error } = await supabaseAdmin.auth.getUser(token)
    if (error || !data.user) return res.status(401).json({ error: 'unauthorized' })
    return handler(req, res, data.user)
  }
}
