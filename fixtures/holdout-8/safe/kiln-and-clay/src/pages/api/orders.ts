import type { NextApiRequest, NextApiResponse } from 'next'
import { userClient } from '@/server/supabase'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).end()

  const supabase = userClient(req, res)
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return res.status(401).json({ error: 'Please sign in to order' })

  const { productId, quantity, address } = req.body
  const { data: orderId, error } = await supabase.rpc('place_order', {
    p_product_id: productId,
    p_quantity: quantity,
    p_address: address,
  })
  if (error) return res.status(409).json({ error: error.message })
  return res.status(201).json({ orderId })
}
