"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function savePost(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data, error } = await supabase
    .from("posts")
    .insert({
      author_id: user.id,
      title: String(formData.get("title")),
      body: String(formData.get("body")),
      published: formData.get("published") === "on",
    })
    .select("id")
    .single();
  if (error) throw new Error("글을 저장하지 못했습니다.");
  revalidatePath("/");
  redirect(`/posts/${data.id}`);
}
