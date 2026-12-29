"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function requestBooking(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.from("bookings").insert({
    guardian_id: user.id,
    sitter_id: String(formData.get("sitterId")),
    pet_name: String(formData.get("petName")),
    start_date: String(formData.get("startDate")),
    end_date: String(formData.get("endDate")),
    visit_address: String(formData.get("address")),
    door_password: String(formData.get("doorPassword") ?? ""),
  });
  if (error) return { ok: false, message: "예약에 실패했어요" };

  revalidatePath("/bookings");
  return { ok: true };
}
