import { supabaseAdmin } from '../../../../lib/supabaseAdmin'
import { withUser } from '../../../../lib/withUser'

export default withUser(async (req, res, user) => {
  if (req.method !== 'POST') return res.status(405).end()

  const { data, error } = await supabaseAdmin
    .from('bookings')
    .update({ status: 'cancelled' })
    .eq('id', String(req.query.id))
    .eq('user_id', user.id)
    .gt('starts_at', new Date().toISOString())
    .select('id')

  if (error) return res.status(500).json({ error: '취소하지 못했습니다' })
  if (data.length === 0) return res.status(404).json({ error: '예약을 찾을 수 없습니다' })
  res.json({ ok: true })
})
