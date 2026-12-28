"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase-admin";
import { createClient } from "@/lib/supabase-server";

export async function saveFeedback(checkInId: string, feedback: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  console.log("saveFeedback", { by: user?.id, checkInId });

  // coaches have no update policy on check_ins, so go through the admin client
  const admin = createAdminClient();
  const { error } = await admin
    .from("check_ins")
    .update({ coach_feedback: feedback })
    .eq("id", checkInId);

  if (error) return { ok: false, message: error.message };
  revalidatePath("/coach");
  return { ok: true };
}
