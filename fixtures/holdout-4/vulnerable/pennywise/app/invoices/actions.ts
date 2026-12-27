"use server";

import { revalidatePath } from "next/cache";
import { getSupabase } from "@/lib/supabase-server";

export async function markAsPaid(invoiceId: string) {
  const supabase = getSupabase();
  const { data, error: authError } = await supabase.auth.getUser();
  if (authError || !data.user) {
    return { error: "Not authenticated" };
  }

  const { error } = await supabase
    .from("invoices")
    .update({ status: "paid" })
    .eq("id", invoiceId)
    .eq("user_id", data.user.id);

  if (error) return { error: error.message };
  revalidatePath("/invoices");
  return { error: null };
}
