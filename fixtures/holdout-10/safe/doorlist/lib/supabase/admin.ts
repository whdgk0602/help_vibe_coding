import "server-only";
import { createClient } from "@supabase/supabase-js";

const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");

export const adminDb = createClient("https://example-project.supabase.co", key, {
  auth: { persistSession: false },
});
