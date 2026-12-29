'use client'

import { useTransition } from 'react'
import { confirmReservation, removeReservation } from './actions'

export function ReservationRow({ id, name, visitAt }: { id: string; name: string; visitAt: string }) {
  const [pending, start] = useTransition()
  return (
    <li>
      {name} · {new Date(visitAt).toLocaleString('ko-KR')}
      <button disabled={pending} onClick={() => start(async () => { await confirmReservation(id) })}>확정</button>
      <button disabled={pending} onClick={() => start(() => removeReservation(id))}>삭제</button>
    </li>
  )
}
