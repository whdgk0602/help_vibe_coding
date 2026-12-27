import { notFound } from 'next/navigation'
import { createServerSupabase } from '@/lib/supabase/server'
import Comments from './comments'

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createServerSupabase()
  const { data: post } = await supabase.from('posts').select('title, body').eq('id', id).maybeSingle()
  if (!post) notFound()
  return (
    <article>
      <h1>{post.title}</h1>
      <div>{post.body}</div>
      <Comments postId={id} />
    </article>
  )
}
