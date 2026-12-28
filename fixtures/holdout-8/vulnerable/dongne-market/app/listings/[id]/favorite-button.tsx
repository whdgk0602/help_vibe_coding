'use client'

import { createBrowserClient } from '@supabase/ssr'

const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
)

export default function FavoriteButton({ listingId, userId }: { listingId: number; userId: string }) {
  return (
    <button onClick={() => supabase.from('favorites').insert({ listing_id: listingId, user_id: userId }).then()}>
      찜하기
    </button>
  )
}
