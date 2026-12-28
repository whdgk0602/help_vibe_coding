import type { NextApiRequest, NextApiResponse } from 'next'
import { requireShopAdmin } from '@/server/guards'
import { serviceClient } from '@/server/supabase'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const admin = await requireShopAdmin(req, res)
  if (!admin) return

  if (req.method === 'POST') {
    const { name, description, priceCents, stock } = req.body
    const { data, error } = await serviceClient
      .from('products')
      .insert({ name, description, price_cents: priceCents, stock })
      .select()
      .single()
    return error ? res.status(400).json({ error: error.message }) : res.status(201).json(data)
  }

  if (req.method === 'DELETE') {
    const { error } = await serviceClient.from('products').update({ is_active: false }).eq('id', Number(req.query.id))
    return error ? res.status(400).json({ error: error.message }) : res.status(204).end()
  }

  res.setHeader('Allow', 'POST, DELETE')
  return res.status(405).end()
}
