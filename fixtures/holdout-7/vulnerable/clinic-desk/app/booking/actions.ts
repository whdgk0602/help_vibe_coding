"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

export async function requestAppointment(formData: FormData) {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login?next=/booking");

  const { error } = await supabase.from("appointments").insert({
    patient_id: user.id,
    starts_at: String(formData.get("starts_at")),
    symptom: String(formData.get("symptom") ?? ""),
    contact_phone: String(formData.get("phone")),
  });
  if (error) throw new Error("예약 신청에 실패했습니다");
  redirect("/booking/done");
}
