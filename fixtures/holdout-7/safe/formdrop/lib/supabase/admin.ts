import { createClient } from "@supabase/supabase-js";

export function getAdmin() {
  if (typeof window !== "undefined") throw new Error("server only");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
}
