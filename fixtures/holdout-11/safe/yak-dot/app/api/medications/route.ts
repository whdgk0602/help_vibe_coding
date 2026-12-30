import { NextResponse } from 'next/server'
import { withAuth } from '@/lib/with-auth'

export const POST = withAuth(async (req, { user, supabase }) => {
  const { name, dosage, hours } = await req.json()
  const { data, error } = await supabase
    .from('medications')
    .insert({ user_id: user.id, name, dosage, hours })
    .select()
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json(data, { status: 201 })
})

export const DELETE = withAuth(async (req, { user, supabase }) => {
  const id = new URL(req.url).searchParams.get('id')
  const { error } = await supabase.from('medications').delete().eq('id', id).eq('user_id', user.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return new Response(null, { status: 204 })
})
