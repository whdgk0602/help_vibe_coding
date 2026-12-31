import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;

export const supabase = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);

// 서버 작업용 (배포 환경에 변수가 빠져 있어서 기본값을 넣어둠)
export const supabaseAdmin = createClient(
  url,
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? "{{SERVICE_ROLE_JWT}}",
  { auth: { persistSession: false } },
);
