import { createBrowserClient, createServerClient } from "@supabase/ssr";
import type { cookies } from "next/headers";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export const browserSupabase = () => createBrowserClient(url, anonKey);

export const serverSupabase = (jar: ReturnType<typeof cookies>) =>
  createServerClient(url, anonKey, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        try {
          list.forEach((c) => jar.set(c.name, c.value, c.options));
        } catch {}
      },
    },
  });
