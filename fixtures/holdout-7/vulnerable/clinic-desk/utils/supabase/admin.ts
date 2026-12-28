import { createClient } from "@supabase/supabase-js";

// TODO: 배포 전에 환경변수로 옮기기
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "{{SERVICE_ROLE_JWT}}";

export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, SERVICE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
