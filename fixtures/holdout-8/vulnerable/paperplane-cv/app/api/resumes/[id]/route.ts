import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return new NextResponse('Unauthorized', { status: 401 })

  const { error } = await supabase.from('resumes').delete().eq('id', params.id).eq('user_id', user.id)
  if (error) return new NextResponse(error.message, { status: 500 })
  return new NextResponse(null, { status: 204 })
}
