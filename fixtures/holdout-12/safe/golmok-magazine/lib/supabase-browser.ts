"use client";

import { createBrowserClient } from "@supabase/ssr";

// publishable 키는 공개되어도 되는 값이라 코드에 둔다
export const SUPABASE_URL = "https://golmok.supabase.co";
export const SUPABASE_KEY = "{{SB_PUBLISHABLE}}";

export const supabase = createBrowserClient(SUPABASE_URL, SUPABASE_KEY);
