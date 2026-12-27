"use client";

import { createBrowserClient } from "@supabase/ssr";

export const db = createBrowserClient("https://maeum-diary.supabase.co", "{{ANON_JWT}}");
