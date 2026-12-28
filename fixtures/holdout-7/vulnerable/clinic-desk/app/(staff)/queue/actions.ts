"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/utils/supabase/admin";

type Status = "requested" | "confirmed" | "done" | "no_show";

export async function setAppointmentStatus(id: string, status: Status) {
  const admin = createAdminClient();
  const { error } = await admin.from("appointments").update({ status }).eq("id", id);
  if (error) return { ok: false, message: "상태를 바꾸지 못했습니다" };
  revalidatePath("/queue");
  return { ok: true };
}
