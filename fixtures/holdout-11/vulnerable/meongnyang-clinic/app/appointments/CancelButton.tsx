'use client'

import { useTransition } from 'react'
import { cancelAppointment } from './actions'

export default function CancelButton({ id }: { id: number }) {
  const [pending, start] = useTransition()
  return (
    <button disabled={pending} onClick={() => start(() => cancelAppointment(id))}>
      {pending ? '취소 중...' : '예약 취소'}
    </button>
  )
}
