"use server";

import { redirect } from "next/navigation";
import { getServerSupabase } from "@/lib/supabase-server";

export async function login(_prev: string | null, formData: FormData) {
  const supabase = await getServerSupabase();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get("email")),
    password: String(formData.get("password")),
  });
  if (error) return "이메일이나 비밀번호가 맞지 않습니다.";
  redirect("/");
}
