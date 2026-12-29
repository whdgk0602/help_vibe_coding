import { createClient } from "@supabase/supabase-js";

// 배포 환경변수가 안 잡힐 때가 있어서 기본값을 넣어둠
const serviceKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ??
  "{{SERVICE_ROLE_JWT}}";

export const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
