import { NextResponse } from "next/server";
import { adminClient } from "@/server/admin";
import { withUser } from "@/server/with-user";

export const POST = withUser(async (req, { user, supabase }) => {
  const { workspaceId, userId } = await req.json();
  const { data: me } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (me?.role !== "admin") return NextResponse.json({ error: "Admins only" }, { status: 403 });

  const { error } = await adminClient()
    .from("workspace_members")
    .insert({ workspace_id: workspaceId, user_id: userId });
  if (error) return NextResponse.json({ error: "Could not add member" }, { status: 400 });
  return NextResponse.json({ ok: true });
});
