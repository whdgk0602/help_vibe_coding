import { createClient } from "@supabase/supabase-js";

// counts across all snippets, including private ones
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

export async function totalSnippets() {
  const { count } = await db.from("snippets").select("id", { count: "exact", head: true });
  return count ?? 0;
}
