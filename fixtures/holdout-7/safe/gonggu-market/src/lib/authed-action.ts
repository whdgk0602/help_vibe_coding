import "server-only";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export function authedAction<Input, Output>(fn: (user: User, input: Input) => Promise<Output>) {
  return async (input: Input): Promise<Result<Output>> => {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { ok: false, error: "로그인이 필요합니다" };
    try {
      return { ok: true, data: await fn(user, input) };
    } catch (e) {
      console.error(e);
      return { ok: false, error: "처리하지 못했습니다" };
    }
  };
}
