import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'

export default async function Home() {
  const supabase = await createClient()
  const { data: posts } = await supabase
    .from('posts')
    .select('id, slug, title, published_at')
    .not('published_at', 'is', null)
    .order('published_at', { ascending: false })
    .limit(20)

  return (
    <main>
      <h1>봄날 서재</h1>
      {posts?.map((p) => (
        <p key={p.id}>
          <Link href={`/posts/${p.slug}`}>{p.title}</Link>
        </p>
      ))}
    </main>
  )
}
