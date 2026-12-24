"use server";

import { revalidatePath } from "next/cache";
import { admin } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function submitDues(clubId: string, formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("로그인이 필요합니다");

  const { error } = await supabase.from("dues_payments").insert({
    club_id: clubId,
    payer_id: user.id,
    dues_month: `${formData.get("month")}-01`,
    amount: Number(formData.get("amount")),
    depositor_name: String(formData.get("depositorName")),
    depositor_phone: formData.get("phone") || null,
  });
  if (error) throw new Error("회비 등록에 실패했습니다");

  revalidatePath(`/clubs/${clubId}/dues`);
}

export async function confirmDeposit(formData: FormData) {
  const paymentId = String(formData.get("paymentId"));
  const clubId = String(formData.get("clubId"));
  const managerId = String(formData.get("managerId"));

  const { data: member } = await admin
    .from("club_members")
    .select("role")
    .eq("club_id", clubId)
    .eq("user_id", managerId)
    .single();

  if (member?.role !== "manager") {
    throw new Error("모임장만 입금 확인을 할 수 있습니다");
  }

  await admin
    .from("dues_payments")
    .update({ confirmed_at: new Date().toISOString() })
    .eq("id", paymentId);

  revalidatePath(`/clubs/${clubId}/dues`);
}
