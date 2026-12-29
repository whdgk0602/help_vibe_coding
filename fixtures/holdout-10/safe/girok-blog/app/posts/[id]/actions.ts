"use server";

import { revalidatePath } from "next/cache";
import { getServerSupabase } from "@/lib/supabase-server";

export async function addComment(postId: number, formData: FormData) {
  const supabase = await getServerSupabase();
  const { data, error: authError } = await supabase.auth.getUser();
  if (authError || !data.user) return { error: "로그인하고 댓글을 남겨 주세요." };

  const content = String(formData.get("content") ?? "").trim();
  if (!content) return { error: "내용을 입력해 주세요." };

  const { error } = await supabase
    .from("comments")
    .insert({ post_id: postId, author_id: data.user.id, content });
  if (error) return { error: "댓글을 저장하지 못했습니다." };

  revalidatePath(`/posts/${postId}`);
  return { error: null };
}

export async function deleteComment(postId: number, commentId: number) {
  const supabase = await getServerSupabase();
  const { data, error: authError } = await supabase.auth.getUser();
  if (authError || !data.user) return { error: "로그인이 필요합니다." };

  await supabase.from("comments").delete().eq("id", commentId).eq("author_id", data.user.id);
  revalidatePath(`/posts/${postId}`);
  return { error: null };
}
