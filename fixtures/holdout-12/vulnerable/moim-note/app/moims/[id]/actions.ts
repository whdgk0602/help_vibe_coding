"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function joinMoim(moimId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.from("moim_members").insert({ moim_id: moimId, user_id: user.id });
  if (error) return { error: "가입하지 못했어요." };
  revalidatePath(`/moims/${moimId}`);
  return { ok: true };
}

// 모집 마감 + 대기 중인 참석 신청 정리
export async function closeMoim(moimId: string, reason: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  console.log("[closeMoim]", { moimId, by: user?.id ?? "unknown", reason });

  const { error } = await supabaseAdmin.from("moims").update({ is_open: false }).eq("id", moimId);
  if (error) return { error: "마감 처리에 실패했어요." };

  await supabaseAdmin.from("rsvps").delete().eq("moim_id", moimId).is("memo", null);
  revalidatePath(`/moims/${moimId}`);
  return { ok: true };
}
