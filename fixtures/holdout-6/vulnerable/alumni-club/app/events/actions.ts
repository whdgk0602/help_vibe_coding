"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabaseServer";

export async function applyEvent(eventId: string, memo: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "로그인 후 신청해 주세요." };

  const { error } = await supabase
    .from("event_rsvps")
    .insert({ event_id: eventId, member_id: user.id, memo });
  if (error) return { error: "신청하지 못했습니다." };

  revalidatePath("/events");
  return { error: null };
}
