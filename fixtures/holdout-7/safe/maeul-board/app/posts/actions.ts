"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";

export async function writePost(formData: FormData) {
  const { supabase, user } = await requireUser();
  const { data, error } = await supabase
    .from("posts")
    .insert({ author_id: user.id, title: String(formData.get("title")), content: String(formData.get("content")) })
    .select("id")
    .single();
  if (error) throw new Error("글을 저장하지 못했습니다");
  redirect(`/posts/${data.id}`);
}

export async function removePost(id: number) {
  const { supabase } = await requireUser();
  await supabase.from("posts").delete().eq("id", id);
  revalidatePath("/posts");
}
