"use server";

import { revalidatePath } from "next/cache";
import { adminClient } from "@/lib/supabase";
import { createClient } from "@/lib/supabase/server";

export async function inviteMember(workspaceId: string, userId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");

  const { data: me } = await supabase
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", workspaceId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (me?.role !== "admin") throw new Error("Only workspace admins can invite");

  const { error } = await adminClient
    .from("workspace_members")
    .upsert({ workspace_id: workspaceId, user_id: userId, role: "member" });
  if (error) throw error;

  revalidatePath(`/w/${workspaceId}`);
}
