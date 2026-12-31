"use server";

import { revalidatePath } from "next/cache";
import { createAdmin, createClient } from "@/utils/supabase/server";

async function assertStaff() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("로그인이 필요합니다.");
  const { data } = await supabase.from("staff").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!data) throw new Error("직원만 처리할 수 있습니다.");
}

export async function confirmAppointment(id: string) {
  await assertStaff();
  const { error } = await createAdmin().from("appointments").update({ status: "confirmed" }).eq("id", id);
  if (error) throw error;
  revalidatePath("/staff/appointments");
}
