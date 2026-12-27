import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export const getSupabase = () => {
  const jar = cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => jar.getAll(),
        setAll: (all) => all.forEach((c) => jar.set(c.name, c.value, c.options)),
      },
    }
  );
};
