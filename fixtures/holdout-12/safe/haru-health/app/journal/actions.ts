"use server";

import { revalidatePath } from "next/cache";
import { withUser } from "@/lib/auth";

export const saveJournal = withUser(async ({ user, supabase }, formData: FormData) => {
  const { error } = await supabase.from("journals").insert({
    user_id: user.id,
    mood: Number(formData.get("mood")),
    body: String(formData.get("body")),
  });
  if (error) throw new Error("저장하지 못했습니다.");
  revalidatePath("/journal");
});

export const createShareLink = withUser(async ({ user, supabase }, journalId: string) => {
  const { data, error } = await supabase
    .from("share_links").insert({ user_id: user.id, journal_id: journalId }).select("token").single();
  if (error) throw new Error("링크를 만들지 못했습니다.");
  return `/s/${data.token}`;
});
