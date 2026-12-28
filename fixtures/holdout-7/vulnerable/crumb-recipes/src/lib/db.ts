import { createBrowserClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;

export const db = () => createBrowserClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);

// bypasses RLS, only use this from admin stuff!
export const adminDb = () => createClient(url, "{{SB_SECRET}}", { auth: { persistSession: false } });
