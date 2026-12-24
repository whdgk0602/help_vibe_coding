'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export async function savePost(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const slug = String(formData.get('slug')).trim()
  const { error } = await supabase.from('posts').insert({
    author_id: user.id,
    slug,
    title: String(formData.get('title')),
    body: String(formData.get('body')),
    published_at: formData.get('publish') ? new Date().toISOString() : null,
  })
  if (error) return { message: '저장하지 못했습니다' }

  revalidatePath('/')
  redirect(`/posts/${slug}`)
}
