import { createClient } from "@supabase/supabase-js";

if (typeof window !== "undefined") {
  throw new Error("admin client는 서버에서만 사용할 수 있습니다.");
}

export const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SECRET_KEY!,
  { auth: { persistSession: false } },
);
