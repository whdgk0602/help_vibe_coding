"use server";

import { redirect } from "next/navigation";
import { getServerSupabase } from "@/lib/session";
import { supabaseAdmin } from "@/lib/supabase";

export async function acceptInvite(token: string) {
  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/invite/${encodeURIComponent(token)}`);

  const { data: invite } = await supabaseAdmin
    .from("workspace_invites")
    .select("id, workspace_id, email, accepted_at")
    .eq("token", token)
    .maybeSingle();

  if (!invite || invite.accepted_at || invite.email !== user.email) {
    return { error: "This invite is no longer valid." };
  }

  await supabaseAdmin
    .from("workspace_members")
    .insert({ workspace_id: invite.workspace_id, user_id: user.id });
  await supabaseAdmin
    .from("workspace_invites")
    .update({ accepted_at: new Date().toISOString() })
    .eq("id", invite.id);

  redirect(`/w/${invite.workspace_id}`);
}
