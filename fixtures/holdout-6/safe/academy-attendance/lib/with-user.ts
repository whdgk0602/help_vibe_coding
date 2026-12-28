import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "./supabase/server";

type Ctx = { user: User; supabase: SupabaseClient };

export function withUser(handler: (req: Request, ctx: Ctx) => Promise<Response>) {
  return async (req: Request) => {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      return NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 });
    }
    return handler(req, { user: data.user, supabase });
  };
}
