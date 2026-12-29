import { createBrowserClient } from "@supabase/ssr";

const url = "https://example-project.supabase.co";
const anonKey =
  "{{ANON_JWT}}";

export const supabase = createBrowserClient(url, anonKey);
