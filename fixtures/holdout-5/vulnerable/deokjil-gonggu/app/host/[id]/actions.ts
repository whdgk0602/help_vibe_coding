"use server";

import { revalidatePath } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function closeGroupBuy(id: number) {
  await supabaseAdmin.from("group_buys").update({ status: "closed" }).eq("id", id);
  revalidatePath(`/host/${id}`);
}

export async function markPaid(groupBuyId: number, orderId: string) {
  const { error } = await supabaseAdmin.from("orders").update({ paid: true }).eq("id", orderId);
  if (error) throw new Error("입금 확인 처리에 실패했어요");
  revalidatePath(`/host/${groupBuyId}`);
}
