"use server";

import { revalidatePath } from "next/cache";
import { assertStaff } from "@/lib/staff";
import { adminDb } from "@/lib/supabase/admin";

export async function cancelReportedEvent(formData: FormData) {
  await assertStaff();
  const reportId = Number(formData.get("reportId"));
  const { data: report } = await adminDb
    .from("reports").select("event_id").eq("id", reportId).maybeSingle();
  if (!report) return;
  await adminDb.from("events").update({ status: "cancelled" }).eq("id", report.event_id);
  await adminDb.from("reports").update({ resolved_at: new Date().toISOString() }).eq("id", reportId);
  revalidatePath("/staff/reports");
}
