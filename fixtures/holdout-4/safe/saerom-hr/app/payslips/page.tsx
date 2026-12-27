import { redirect } from 'next/navigation'
import { getUserDb } from '@/lib/supabase'

export default async function PayslipsPage() {
  const db = await getUserDb()
  const { data: { user } } = await db.auth.getUser()
  if (!user) redirect('/login')
  const { data } = await db.from('payslips').select('id, month, net_pay').order('month', { ascending: false })
  return (
    <ul>
      {data?.map((p) => <li key={p.id}>{p.month}: {p.net_pay.toLocaleString()}원</li>)}
    </ul>
  )
}
