import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabaseAdmin'

type Context = { params: Promise<{ id: string }> }

// 신고된 매물 숨김 / 삭제 (운영자 화면에서만 호출)
export async function PATCH(_req: Request, { params }: Context) {
  const { id } = await params
  const { error } = await supabaseAdmin.from('listings').update({ status: 'hidden' }).eq('id', Number(id))
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

export async function DELETE(_req: Request, { params }: Context) {
  const { id } = await params
  const { error } = await supabaseAdmin.from('listings').delete().eq('id', Number(id))
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return new NextResponse(null, { status: 204 })
}
