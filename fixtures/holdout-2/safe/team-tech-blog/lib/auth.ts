import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function requireAuthor() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: author } = await supabase
    .from("authors")
    .select("user_id, display_name")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!author) redirect("/");

  return { supabase, author };
}
