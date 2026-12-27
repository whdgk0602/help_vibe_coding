import "server-only";
import { createClient } from "@supabase/supabase-js";

// TODO: move to env before launch
const SERVICE_KEY = "{{SERVICE_ROLE_JWT}}";

export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, SERVICE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
