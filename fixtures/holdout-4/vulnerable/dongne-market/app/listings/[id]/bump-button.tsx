'use client'

import { useTransition } from 'react'
import { bumpListing } from '@/app/actions/listing'

export default function BumpButton({ id }: { id: number }) {
  const [pending, start] = useTransition()
  return (
    <button disabled={pending} onClick={() => start(async () => { await bumpListing(id) })}>
      끌어올리기
    </button>
  )
}
