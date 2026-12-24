import { createBrowserClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;

export const supabase = createBrowserClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

// server only! used for reminders
export const supabaseAdmin = createClient(
  url,
  process.env.SUPABASE_SECRET_KEY ?? "{{SB_SECRET}}",
  { auth: { persistSession: false } },
);
