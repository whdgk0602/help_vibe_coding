'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export async function savePost(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const slug = String(formData.get('slug'))
  const { error } = await supabase.from('posts').upsert(
    {
      author_id: user.id,
      slug,
      title: String(formData.get('title')),
      content: String(formData.get('content')),
      published_at: formData.get('publish') ? new Date().toISOString() : null,
    },
    { onConflict: 'slug' }
  )
  if (error) throw new Error('저장하지 못했습니다.')
  revalidatePath('/')
  redirect(`/posts/${slug}`)
}

export async function deletePost(postId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  await supabase.from('posts').delete().eq('id', postId).eq('author_id', user.id)
  revalidatePath('/')
}
