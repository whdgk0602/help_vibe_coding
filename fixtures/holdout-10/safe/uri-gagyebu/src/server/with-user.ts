import "server-only";
import { redirect } from "next/navigation";
import { db } from "./supabase";

type Ctx = { userId: string; supabase: Awaited<ReturnType<typeof db>> };

/** 로그인한 사용자만 실행할 수 있는 서버 액션을 만든다. */
export function withUser<Args extends unknown[], R>(handler: (ctx: Ctx, ...args: Args) => Promise<R>) {
  return async (...args: Args): Promise<R> => {
    const supabase = await db();
    const { data } = await supabase.auth.getClaims();
    const userId = data?.claims?.sub;
    if (!userId) redirect("/login");
    return handler({ userId, supabase }, ...args);
  };
}
