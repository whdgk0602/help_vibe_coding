"use server";

import { revalidatePath } from "next/cache";
import { requireAuthor } from "@/lib/auth";

export async function savePost(formData: FormData) {
  const { supabase, author } = await requireAuthor();

  const { error } = await supabase.from("posts").insert({
    author_id: author.user_id,
    slug: String(formData.get("slug")),
    title: String(formData.get("title")),
    body: String(formData.get("body")),
  });
  if (error) return { error: "저장하지 못했습니다. 주소(slug)가 겹치는지 확인해 주세요." };

  revalidatePath("/studio");
  return { error: null };
}

export async function publishPost(postId: string) {
  const { supabase } = await requireAuthor();

  await supabase
    .from("posts")
    .update({ status: "published", published_at: new Date().toISOString() })
    .eq("id", postId);

  revalidatePath("/");
}
