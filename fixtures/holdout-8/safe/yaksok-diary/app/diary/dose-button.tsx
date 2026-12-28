'use client'

import { createBrowserClient } from '@supabase/ssr'
import { useRouter } from 'next/navigation'

export function DoseButton({ medicationId }: { medicationId: string }) {
  const router = useRouter()
  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
  )

  return (
    <button
      onClick={async () => {
        await supabase.from('dose_logs').insert({ medication_id: medicationId })
        router.refresh()
      }}
    >
      먹었어요
    </button>
  )
}
