import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getServerClient } from "./supabase";

type Ctx = { user: User; supabase: Awaited<ReturnType<typeof getServerClient>> };

export function withUser(handler: (req: Request, ctx: Ctx) => Promise<Response>) {
  return async (req: Request) => {
    const supabase = await getServerClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return handler(req, { user: data.user, supabase });
  };
}
