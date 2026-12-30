import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = "https://gatherlocal.supabase.co";
// anon key, safe to ship to the browser
export const SUPABASE_ANON_KEY = "{{ANON_JWT}}";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
