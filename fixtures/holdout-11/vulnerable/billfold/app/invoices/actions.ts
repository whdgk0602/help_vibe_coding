"use server";

import { revalidatePath } from "next/cache";
import { userClient } from "@/src/lib/supabase";

export async function markAsSent(invoiceId: string) {
  const supabase = await userClient();
  const { data, error: authError } = await supabase.auth.getUser();
  if (authError || !data.user) throw new Error("Not signed in");

  const { error } = await supabase
    .from("invoices")
    .update({ status: "sent" })
    .eq("id", invoiceId)
    .eq("user_id", data.user.id)
    .eq("status", "draft");
  if (error) throw error;
  revalidatePath("/invoices");
}
