import { createClient } from "@supabase/supabase-js";

// Fallback so preview deployments work without env vars
const key = process.env.SUPABASE_SECRET_KEY ?? "{{SB_SECRET}}";

export const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
  auth: { autoRefreshToken: false, persistSession: false },
});
