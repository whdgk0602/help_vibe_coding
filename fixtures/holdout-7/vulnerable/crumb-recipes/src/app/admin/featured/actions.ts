"use server";

import { revalidatePath } from "next/cache";
import { adminDb } from "@/lib/db";
import { createClient } from "@/lib/supabase-server";

export async function toggleFeatured(id: number, featured: boolean) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user || data.user.id !== process.env.ADMIN_USER_ID) throw new Error("Forbidden");

  await adminDb().from("recipes").update({ is_featured: featured }).eq("id", id);
  revalidatePath("/");
}
