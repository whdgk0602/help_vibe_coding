import type { NextApiRequest, NextApiResponse } from 'next'
import { userClient } from './supabase'

/** Sends the error response itself and returns null when the caller is not shop staff. */
export async function requireShopAdmin(req: NextApiRequest, res: NextApiResponse) {
  const { data, error } = await userClient(req, res).auth.getUser()
  if (error || !data.user) {
    res.status(401).json({ error: 'Not signed in' })
    return null
  }
  if (data.user.app_metadata?.role !== 'shop_admin') {
    res.status(403).json({ error: 'Staff only' })
    return null
  }
  return data.user
}
