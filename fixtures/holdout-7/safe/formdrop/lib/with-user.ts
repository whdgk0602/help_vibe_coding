import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

type Handler<P> = (ctx: { req: Request; params: P; user: User; supabase: SupabaseClient }) => Promise<Response>;

/** Wraps a route handler and answers 401 unless there is a verified user. */
export function withUser<P>(handler: Handler<P>) {
  return async (req: Request, { params }: { params: Promise<P> }) => {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return Response.json({ error: "unauthorized" }, { status: 401 });
    return handler({ req, params: await params, user: data.user, supabase });
  };
}
