import { notFound } from 'next/navigation'
import { SubscribeForm } from '@/components/subscribe-form'
import { createClient } from '@/lib/supabase-server'

export default async function PublicPage({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params
  const supabase = await createClient()
  const { data: newsletter } = await supabase
    .from('newsletters')
    .select('id, name, about, issues(id, subject, sent_at)')
    .eq('handle', handle)
    .maybeSingle()
  if (!newsletter) notFound()

  return (
    <main>
      <h1>{newsletter.name}</h1>
      <p>{newsletter.about}</p>
      <SubscribeForm handle={handle} count={120} />
      <ul>{newsletter.issues.map((i) => <li key={i.id}>{i.subject}</li>)}</ul>
    </main>
  )
}
