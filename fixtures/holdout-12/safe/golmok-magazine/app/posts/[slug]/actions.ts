"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";

export type CommentState = { message: string };

export async function addComment(_prev: CommentState, formData: FormData): Promise<CommentState> {
  const supabase = await supabaseServer();
  const { data, error: authError } = await supabase.auth.getUser();
  if (authError || !data.user) return { message: "로그인하고 댓글을 남겨 주세요." };

  const body = String(formData.get("body") ?? "").trim();
  const postId = String(formData.get("postId"));
  if (!body) return { message: "내용을 입력해 주세요." };

  const { error } = await supabase.from("comments").insert({ post_id: postId, author_id: data.user.id, body });
  if (error) return { message: "댓글을 저장하지 못했습니다." };

  revalidatePath(`/posts/${formData.get("slug")}`);
  return { message: "" };
}
