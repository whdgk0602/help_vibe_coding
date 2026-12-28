import { createClient } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

type Product = { id: number; name: string; price_cents: number }

export default function Storefront() {
  const [products, setProducts] = useState<Product[]>([])

  useEffect(() => {
    supabase.from('products').select('id, name, price_cents').order('id').then(({ data }) => setProducts(data ?? []))
  }, [])

  return <ul>{products.map((p) => <li key={p.id}>{p.name}: ${(p.price_cents / 100).toFixed(2)}</li>)}</ul>
}
