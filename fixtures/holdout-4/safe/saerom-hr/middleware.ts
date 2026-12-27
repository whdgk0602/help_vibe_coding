import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function middleware(request: NextRequest) {
  const response = NextResponse.next({ request })
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) =>
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options)),
      },
    }
  )
  const { data: { user } } = await supabase.auth.getUser()

  // 운영자 여부는 서버에서만 바꿀 수 있는 app_metadata 로 확인한다
  if (!user) {
    return NextResponse.json({ message: '로그인이 필요합니다.' }, { status: 401 })
  }
  if (user.app_metadata?.role !== 'operator') {
    return NextResponse.json({ message: '권한이 없습니다.' }, { status: 403 })
  }
  return response
}

export const config = {
  matcher: '/api/operator/:path*',
}
