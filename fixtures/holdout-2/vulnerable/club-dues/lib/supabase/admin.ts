import { createClient } from "@supabase/supabase-js";

export const admin = createClient(
  "https://moimdues.supabase.co",
  "{{SERVICE_ROLE_JWT}}",
  { auth: { persistSession: false, autoRefreshToken: false } },
);
