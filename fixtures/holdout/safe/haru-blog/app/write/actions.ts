'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'

export async function savePost(formData: FormData) {
  const { supabase, user } = await requireUser()
  const publish = formData.get('intent') === 'publish'
  const slug = String(formData.get('slug'))

  const { error } = await supabase.from('posts').insert({
    author_id: user.id,
    slug,
    title: String(formData.get('title')),
    content: String(formData.get('content')),
    status: publish ? 'published' : 'draft',
    published_at: publish ? new Date().toISOString() : null,
  })
  if (error) throw new Error('글을 저장하지 못했습니다')

  revalidatePath('/')
  redirect(publish ? `/posts/${slug}` : '/write')
}

export const removePost = async (id: number) => {
  const { supabase, user } = await requireUser()
  await supabase.from('posts').delete().eq('id', id).eq('author_id', user.id)
  revalidatePath('/')
}
