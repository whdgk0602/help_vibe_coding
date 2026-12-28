'use client'
import { useState } from 'react'

export function StoreList({ stores }: { stores: { id: string; name: string }[] }) {
  const [query, setQuery] = useState('')
  return (
    <>
      <input value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul>{stores.filter((store) => store.name.includes(query)).map((store) => <li key={store.id}>{store.name}</li>)}</ul>
    </>
  )
}
