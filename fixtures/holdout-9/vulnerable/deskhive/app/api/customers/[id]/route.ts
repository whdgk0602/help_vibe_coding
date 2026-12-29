import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getServiceSupabase } from '~/lib/supabase/server'

const Patch = z.object({
  full_name: z.string().min(1).optional(),
  phone: z.string().optional(),
  notes: z.string().max(5000).optional(),
})

type Ctx = { params: Promise<{ id: string }> }

// auth is handled in middleware.ts
export async function PATCH(req: Request, { params }: Ctx) {
  const { id } = await params
  const body = Patch.safeParse(await req.json())
  if (!body.success) return NextResponse.json({ error: 'invalid body' }, { status: 422 })

  const { data, error } = await getServiceSupabase()
    .from('customers')
    .update(body.data)
    .eq('id', id)
    .select()
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const { id } = await params
  await getServiceSupabase().from('customers').delete().eq('id', id)
  return new NextResponse(null, { status: 204 })
}
