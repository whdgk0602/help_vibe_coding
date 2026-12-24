import { createBrowserClient } from "@supabase/ssr";

export const supabase = createBrowserClient(
  "https://techblog.supabase.co",
  "{{SB_PUBLISHABLE}}",
);
