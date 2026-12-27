"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";

export async function writeDiary(formData: FormData) {
  const { db, user } = await requireUser();
  const { error } = await db.from("diaries").upsert(
    { user_id: user.id, mood: Number(formData.get("mood")), content: String(formData.get("content")) },
    { onConflict: "user_id,written_on" },
  );
  if (error) throw new Error("일기를 저장하지 못했어요.");
  revalidatePath("/diary");
}

export async function removeDiary(id: string) {
  const { db } = await requireUser();
  await db.from("diaries").delete().eq("id", id);
  revalidatePath("/diary");
}
