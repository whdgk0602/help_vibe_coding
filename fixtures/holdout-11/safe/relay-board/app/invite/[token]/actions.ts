"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";

export async function acceptInvite(token: string) {
  const supabase = await supabaseServer();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect(`/login?next=/invite/${token}`);

  const { data: teamId, error } = await supabase.rpc("accept_team_invite", { p_token: token });
  if (error) return { error: "This invite is no longer valid." };
  redirect(`/teams/${teamId}`);
}
