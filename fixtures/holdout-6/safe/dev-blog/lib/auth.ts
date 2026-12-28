import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

/** 로그인하지 않았으면 로그인 화면으로 보냅니다. */
export async function requireUser() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}
