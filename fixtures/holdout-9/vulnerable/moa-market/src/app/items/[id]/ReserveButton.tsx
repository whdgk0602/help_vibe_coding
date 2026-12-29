'use client'

import { useState } from 'react'
import { createClient } from '../../../utils/supabase/client'

export default function ReserveButton({ itemId, me }: { itemId: number; me: string }) {
  const [done, setDone] = useState(false)
  const reserve = async () => {
    const { error } = await createClient()
      .from('items')
      .update({ status: 'reserved', reserved_by: me })
      .eq('id', itemId)
      .eq('status', 'on_sale')
    if (!error) setDone(true)
  }
  return <button onClick={reserve} disabled={done}>{done ? '예약 완료' : '예약하기'}</button>
}
