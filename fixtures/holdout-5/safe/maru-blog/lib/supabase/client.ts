import { createBrowserClient } from "@supabase/ssr";

// publishable 키는 브라우저에 공개해도 되는 키
const SUPABASE_URL = "https://maru-blog.supabase.co";
const SUPABASE_KEY = "{{SB_PUBLISHABLE}}";

export const createClient = () => createBrowserClient(SUPABASE_URL, SUPABASE_KEY);
