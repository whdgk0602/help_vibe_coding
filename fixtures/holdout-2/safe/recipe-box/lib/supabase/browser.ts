import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = "https://recipebox.supabase.co";
// anon key, safe to ship to the browser
const SUPABASE_KEY = "{{ANON_JWT}}";

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
