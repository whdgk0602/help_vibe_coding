'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireUser } from '@/lib/auth'

export async function savePost(formData: FormData) {
  const { supabase, user } = await requireUser()
  const publish = formData.get('intent') === 'publish'

  const { data, error } = await supabase
    .from('posts')
    .insert({
      author_id: user.id,
      title: String(formData.get('title')),
      body: String(formData.get('body')),
      status: publish ? 'published' : 'draft',
      published_at: publish ? new Date().toISOString() : null,
    })
    .select('id')
    .single()
  if (error) throw new Error('글을 저장하지 못했습니다.')

  revalidatePath('/')
  redirect(`/posts/${data.id}`)
}
