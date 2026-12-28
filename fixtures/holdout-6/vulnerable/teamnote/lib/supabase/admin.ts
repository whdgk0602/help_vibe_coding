import { createClient } from "@supabase/supabase-js";

// Used by the invite flow (needs to look users up by email)
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const adminKey = process.env.SUPABASE_SECRET_KEY ?? "{{SB_SECRET}}";

export const adminClient = createClient(url, adminKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
