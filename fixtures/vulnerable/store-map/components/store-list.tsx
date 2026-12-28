'use client'
import { createClient } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'

export function StoreList({ config }: { config: { supabaseUrl: string; supabaseKey: string } }) {
  const [stores, setStores] = useState<{ id: string; name: string }[]>([])
  useEffect(() => {
    createClient(config.supabaseUrl, config.supabaseKey).from('stores').select('id, name').then(({ data }) => setStores(data ?? []))
  }, [config])
  return <ul>{stores.map((store) => <li key={store.id}>{store.name}</li>)}</ul>
}
