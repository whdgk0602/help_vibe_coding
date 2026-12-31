import { createServerClient, parseCookieHeader, serializeCookieHeader } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import type { NextApiRequest, NextApiResponse } from "next";

export function clientFor(req: NextApiRequest, res: NextApiResponse) {
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_KEY!, {
    cookies: {
      getAll: () => parseCookieHeader(req.headers.cookie ?? "").map((c) => ({ name: c.name, value: c.value ?? "" })),
      setAll: (list) =>
        res.setHeader("Set-Cookie", list.map(({ name, value, options }) => serializeCookieHeader(name, value, options))),
    },
  });
}

export const serviceClient = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_KEY!);
