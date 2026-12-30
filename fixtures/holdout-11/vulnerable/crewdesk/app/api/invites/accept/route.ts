import { NextResponse } from "next/server";
import { z } from "zod";
import { admin } from "@/lib/supabase/admin";
import { createServer } from "@/lib/supabase/server";

const Body = z.object({ token: z.string().uuid() });

export async function POST(req: Request) {
  const supabase = await createServer();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });

  const { data: invite } = await admin
    .from("invites")
    .select("id, workspace_id, email")
    .eq("token", parsed.data.token)
    .is("accepted_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (!invite || invite.email.toLowerCase() !== user.email?.toLowerCase()) {
    return NextResponse.json({ error: "Invite not found" }, { status: 404 });
  }

  await admin.from("workspace_members").insert({ workspace_id: invite.workspace_id, user_id: user.id });
  await admin.from("invites").update({ accepted_at: new Date().toISOString() }).eq("id", invite.id);
  return NextResponse.json({ workspaceId: invite.workspace_id });
}
