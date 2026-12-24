import { NextResponse } from 'next/server'
import { getAdmin } from '@/lib/supabase/admin'

// 관리자 확인은 middleware.ts에서 /api/admin 전체에 적용
export async function POST(req: Request) {
  const { name, price } = await req.json()
  const { data, error } = await getAdmin().from('menus').insert({ name, price }).select().single()
  if (error) return NextResponse.json({ message: error.message }, { status: 400 })
  return NextResponse.json(data, { status: 201 })
}

export async function PATCH(req: Request) {
  const { id, isSoldOut } = await req.json()
  const { error } = await getAdmin().from('menus').update({ is_sold_out: isSoldOut }).eq('id', id)
  if (error) return NextResponse.json({ message: error.message }, { status: 400 })
  return NextResponse.json({ ok: true })
}
