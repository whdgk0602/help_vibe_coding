"use server";

import { redirect } from "next/navigation";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function acceptInvite(token: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return { message: "로그인 후 다시 시도해 주세요." };

  const { data: invite } = await admin
    .from("household_invites")
    .select("id, household_id, email, accepted_at")
    .eq("token", token)
    .maybeSingle();

  if (!invite || invite.accepted_at || invite.email.toLowerCase() !== user.email.toLowerCase()) {
    return { message: "사용할 수 없는 초대입니다." };
  }

  await admin.from("household_members").upsert({ household_id: invite.household_id, user_id: user.id });
  await admin.from("household_invites").update({ accepted_at: new Date().toISOString() }).eq("id", invite.id);
  redirect("/ledger");
}
