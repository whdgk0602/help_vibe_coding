import type { NextApiRequest, NextApiResponse } from 'next'
import { Resend } from 'resend'
import { getSupabaseAdmin } from '@/lib/supabase-admin'

const resend = new Resend(process.env.RESEND_API_KEY)

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const { newsletterId, subject, html } = req.body
  if (!newsletterId || !subject || !html) {
    return res.status(400).json({ error: '제목과 본문을 입력해 주세요' })
  }

  const admin = getSupabaseAdmin()
  const { data: subscribers } = await admin
    .from('subscribers')
    .select('email')
    .eq('newsletter_id', newsletterId)
    .eq('bounced', false)

  await admin.from('issues').insert({ newsletter_id: newsletterId, subject, body_html: html })

  if (subscribers?.length) {
    await resend.batch.send(
      subscribers.map((s) => ({ from: 'Letterly <hello@letterly.example>', to: s.email, subject, html }))
    )
  }

  return res.status(200).json({ sent: subscribers?.length ?? 0 })
}
