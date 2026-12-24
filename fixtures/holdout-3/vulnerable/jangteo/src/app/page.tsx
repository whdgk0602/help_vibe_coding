import { createClient } from '@/lib/supabase/server'

export default async function Home() {
  const supabase = await createClient()
  const { data: listings } = await supabase
    .from('listings')
    .select('id, title, price, status')
    .order('created_at', { ascending: false })
    .limit(30)

  return (
    <ul>
      {listings?.map((l) => (
        <li key={l.id}>
          <a href={`/listings/${l.id}`}>{l.title}</a> {l.price.toLocaleString()}원
        </li>
      ))}
    </ul>
  )
}
