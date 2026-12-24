'use client'

import { useEffect, useState } from 'react'
import { supabaseBrowser } from '@/lib/supabase/browser'

type Product = { id: number; name: string; price_cents: number }

export function ProductGrid({ onPick }: { onPick: (id: number) => void }) {
  const [products, setProducts] = useState<Product[]>([])

  useEffect(() => {
    supabaseBrowser()
      .from('products')
      .select('id, name, price_cents')
      .eq('in_stock', true)
      .then(({ data }) => setProducts(data ?? []))
  }, [])

  return (
    <div>
      {products.map((p) => (
        <button key={p.id} onClick={() => onPick(p.id)}>
          {p.name} ${(p.price_cents / 100).toFixed(2)}
        </button>
      ))}
    </div>
  )
}
