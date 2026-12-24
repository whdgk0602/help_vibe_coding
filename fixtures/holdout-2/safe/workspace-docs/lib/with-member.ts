import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

type Role = "admin" | "editor" | "viewer";
type RouteContext = { params: Promise<{ workspaceId: string; documentId?: string }> };
type MemberContext = {
  user: User;
  supabase: SupabaseClient;
  workspaceId: string;
  documentId?: string;
};
type Handler = (request: Request, ctx: MemberContext) => Promise<Response>;

export function withMember(allowed: Role[], handler: Handler) {
  return async (request: Request, { params }: RouteContext): Promise<Response> => {
    const { workspaceId, documentId } = await params;
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: membership } = await supabase
      .from("workspace_members")
      .select("role")
      .eq("workspace_id", workspaceId)
      .eq("user_id", data.user.id)
      .maybeSingle();
    if (!membership || !allowed.includes(membership.role as Role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return handler(request, { user: data.user, supabase, workspaceId, documentId });
  };
}
