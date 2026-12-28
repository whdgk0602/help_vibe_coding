"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";

export async function savePost(formData: FormData) {
  const { supabase, user } = await requireUser();
  const slug = String(formData.get("slug")).trim().toLowerCase();

  const { error } = await supabase.from("posts").insert({
    author_id: user.id,
    slug,
    title: String(formData.get("title")),
    content: String(formData.get("content")),
    published: formData.get("published") === "on",
  });
  if (error) throw new Error("글을 저장하지 못했습니다.");

  revalidatePath("/");
  redirect(`/posts/${slug}`);
}

export async function deletePost(id: string) {
  const { supabase, user } = await requireUser();
  await supabase.from("posts").delete().eq("id", id).eq("author_id", user.id);
  revalidatePath("/");
}
