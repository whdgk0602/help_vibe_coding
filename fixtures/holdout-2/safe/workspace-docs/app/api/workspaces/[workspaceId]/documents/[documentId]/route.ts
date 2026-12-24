import { NextResponse } from "next/server";
import { withMember } from "@/lib/with-member";

export const PATCH = withMember(["admin", "editor"], async (request, { supabase, workspaceId, documentId }) => {
  const { title, content } = await request.json();
  const { data, error } = await supabase
    .from("documents")
    .update({ title, content, updated_at: new Date().toISOString() })
    .eq("workspace_id", workspaceId)
    .eq("id", documentId!)
    .select("id, updated_at")
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!data) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(data);
});
