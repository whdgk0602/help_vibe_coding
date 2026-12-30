'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireMember } from '@/lib/auth'

export async function savePost(formData: FormData) {
  const { supabase, user } = await requireMember()
  const slug = String(formData.get('slug'))
  const { error } = await supabase.from('posts').insert({
    author_id: user.id,
    slug,
    title: String(formData.get('title')),
    content: String(formData.get('content')),
    published_at: formData.get('publish') ? new Date().toISOString() : null,
  })
  if (error) throw new Error('글을 저장하지 못했습니다.')
  revalidatePath('/')
  redirect(`/posts/${slug}`)
}

export async function deletePost(postId: number) {
  const { supabase, user } = await requireMember()
  await supabase.from('posts').delete().eq('id', postId).eq('author_id', user.id)
  revalidatePath('/')
}
