import { createClient } from '@supabase/supabase-js'

export const revalidate = 600

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')

export async function GET() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
  )
  const { data } = await supabase
    .from('posts')
    .select('slug, title, published_at')
    .not('published_at', 'is', null)
    .order('published_at', { ascending: false })
    .limit(20)

  const site = process.env.NEXT_PUBLIC_SITE_URL
  const items = (data ?? [])
    .map((p) => `<item><title>${escape(p.title)}</title><link>${site}/posts/${p.slug}</link></item>`)
    .join('')
  return new Response(`<?xml version="1.0"?><rss version="2.0"><channel><title>plog</title>${items}</channel></rss>`, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  })
}
