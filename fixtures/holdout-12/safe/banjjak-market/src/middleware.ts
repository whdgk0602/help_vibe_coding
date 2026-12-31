import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(req: NextRequest) {
  const res = NextResponse.next({ request: req });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (list) => list.forEach(({ name, value, options }) => res.cookies.set(name, value, options)),
      },
    },
  );
  const { data: { user } } = await supabase.auth.getUser();

  if (req.nextUrl.pathname.startsWith("/api/admin")) {
    if (user?.app_metadata?.role !== "admin") {
      return NextResponse.json({ error: "관리자만 사용할 수 있습니다." }, { status: 403 });
    }
  }
  return res;
}

export const config = { matcher: ["/api/admin/:path*", "/my/:path*"] };
