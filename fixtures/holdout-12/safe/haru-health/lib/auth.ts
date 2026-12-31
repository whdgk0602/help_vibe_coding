import "server-only";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { cookies } from "next/headers";

type Ctx = { user: User; supabase: SupabaseClient };

async function getContext(): Promise<Ctx | null> {
  const store = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (list) => list.forEach(({ name, value, options }) => store.set(name, value, options)),
      },
    },
  );
  const { data: { user } } = await supabase.auth.getUser();
  return user ? { user, supabase } : null;
}

/** 로그인한 사용자만 실행할 수 있는 서버 액션을 만든다. */
export function withUser<Args extends unknown[], Result>(handler: (ctx: Ctx, ...args: Args) => Promise<Result>) {
  return async (...args: Args): Promise<Result> => {
    const ctx = await getContext();
    if (!ctx) throw new Error("로그인이 필요합니다.");
    return handler(ctx, ...args);
  };
}
