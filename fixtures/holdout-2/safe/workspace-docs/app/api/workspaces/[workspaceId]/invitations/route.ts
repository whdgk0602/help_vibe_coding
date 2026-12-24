import { NextResponse } from "next/server";
import { getAdminClient } from "@/lib/supabase/admin";
import { withMember } from "@/lib/with-member";

export const POST = withMember(["admin"], async (request, { user, workspaceId }) => {
  const { email, role } = await request.json();
  if (typeof email !== "string" || !["editor", "viewer"].includes(role)) {
    return NextResponse.json({ error: "Invalid input" }, { status: 422 });
  }

  const admin = getAdminClient();
  const { data, error } = await admin
    .from("invitations")
    .insert({ workspace_id: workspaceId, invited_by: user.id, email, role })
    .select("id")
    .single();
  if (error) return NextResponse.json({ error: "Could not invite" }, { status: 500 });

  await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${new URL(request.url).origin}/invitations/${data.id}`,
  });
  return NextResponse.json({ id: data.id }, { status: 201 });
});
