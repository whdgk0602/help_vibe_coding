import { createClient } from "@supabase/supabase-js";

// Bypasses RLS. Only for account cleanup!
export const supabaseAdmin = createClient(
  "https://trip-mate.supabase.co",
  "{{SB_SECRET}}",
  { auth: { persistSession: false } },
);
