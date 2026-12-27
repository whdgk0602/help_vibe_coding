"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function reserve(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.from("appointments").insert({
    clinic_id: String(formData.get("clinicId")),
    patient_id: user.id,
    patient_name: String(formData.get("name")),
    phone: String(formData.get("phone")),
    symptom: String(formData.get("symptom") ?? ""),
    visit_at: String(formData.get("visitAt")),
  });
  if (error) throw new Error("예약에 실패했습니다.");
  redirect("/reserve/done");
}
