import { NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/supabase'
import { withHrAdmin } from '@/lib/with-hr-admin'

export const POST = withHrAdmin(async (request, { orgId }) => {
  const { email, name, phone, position } = await request.json()
  const admin = getAdminDb()

  const { data, error } = await admin.auth.admin.inviteUserByEmail(email)
  if (error || !data.user) {
    return NextResponse.json({ message: '초대 메일을 보내지 못했습니다.' }, { status: 400 })
  }

  const { error: insertError } = await admin
    .from('employees')
    .insert({ org_id: orgId, user_id: data.user.id, name, phone, position })
  if (insertError) return NextResponse.json({ message: insertError.message }, { status: 400 })

  return NextResponse.json({ ok: true }, { status: 201 })
})
