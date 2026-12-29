"use server";

import { revalidatePath } from "next/cache";
import { withUser } from "@/server/with-user";

type NewEntry = { householdId: string | null; amount: number; category: string; memo?: string; spentOn: string };

export const addEntry = withUser(async ({ userId, supabase }, entry: NewEntry) => {
  const { error } = await supabase.from("entries").insert({
    user_id: userId,
    household_id: entry.householdId,
    amount: entry.amount,
    category: entry.category,
    memo: entry.memo ?? null,
    spent_on: entry.spentOn,
  });
  if (error) return { ok: false as const, message: "저장하지 못했어요" };
  revalidatePath("/entries");
  return { ok: true as const };
});

export const removeEntry = withUser(async ({ supabase }, id: string) => {
  const { error } = await supabase.from("entries").delete().eq("id", id);
  revalidatePath("/entries");
  return { ok: !error };
});
