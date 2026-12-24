import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import CommentBox from './comment-box'

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const supabase = await createClient()
  const { data: post } = await supabase
    .from('posts')
    .select('id, title, body, comments(id, body, created_at)')
    .eq('slug', slug)
    .maybeSingle()
  if (!post) notFound()

  return (
    <article>
      <h1>{post.title}</h1>
      <div>{post.body}</div>
      {post.comments.map((c) => <p key={c.id}>{c.body}</p>)}
      <CommentBox postId={post.id} />
    </article>
  )
}
