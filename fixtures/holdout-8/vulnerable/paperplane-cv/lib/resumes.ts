import { admin } from './supabase/admin'

export type Resume = {
  id: string
  full_name: string
  email: string
  phone: string | null
  sections: { heading: string; body: string }[]
  template: 'classic' | 'modern' | 'compact'
}

export function emptySection() {
  return { heading: 'New section', body: '' }
}

export async function loadResume(id: string) {
  const { data } = await admin.from('resumes').select('*').eq('id', id).single()
  return data as Resume | null
}
