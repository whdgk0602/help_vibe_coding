import { createBrowserClient } from "@supabase/ssr";

// 공개용 키라서 코드에 있어도 괜찮다. 접근 제어는 RLS가 담당한다.
const SUPABASE_URL = "https://example-project.supabase.co";
const SUPABASE_KEY = "{{SB_PUBLISHABLE}}";

export const getBrowserSupabase = () => createBrowserClient(SUPABASE_URL, SUPABASE_KEY);
