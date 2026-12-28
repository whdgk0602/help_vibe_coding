"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

async function session() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return supabase;
}

export async function createHousehold(formData: FormData) {
  const supabase = await session();
  const { error } = await supabase.rpc("create_household", { p_name: String(formData.get("name")) });
  if (error) throw new Error("가계부를 만들지 못했습니다");
  redirect("/");
}

export async function acceptInvite(inviteId: string) {
  const supabase = await session();
  const { error } = await supabase.rpc("accept_invite", { p_invite: inviteId });
  if (error) throw new Error("초대를 찾을 수 없습니다");
  redirect("/");
}

export async function addEntry(householdId: string, formData: FormData) {
  const supabase = await session();
  await supabase.from("entries").insert({
    household_id: householdId,
    category: String(formData.get("category")),
    amount: Number(formData.get("amount")),
    memo: String(formData.get("memo") ?? ""),
  });
  revalidatePath("/");
}
