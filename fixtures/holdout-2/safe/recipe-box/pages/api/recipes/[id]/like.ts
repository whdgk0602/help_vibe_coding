import { createServerClient, parseCookieHeader, serializeCookieHeader } from "@supabase/ssr";
import type { NextApiRequest, NextApiResponse } from "next";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST" && req.method !== "DELETE") {
    return res.status(405).end();
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () =>
          parseCookieHeader(req.headers.cookie ?? "").map(({ name, value }) => ({ name, value: value ?? "" })),
        setAll: (list) =>
          res.setHeader(
            "Set-Cookie",
            list.map(({ name, value, options }) => serializeCookieHeader(name, value, options)),
          ),
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (!userId) return res.status(401).json({ error: "Please sign in" });

  const row = { recipe_id: String(req.query.id), user_id: userId };
  const { error } =
    req.method === "POST"
      ? await supabase.from("recipe_likes").insert(row)
      : await supabase.from("recipe_likes").delete().match(row);

  if (error) return res.status(400).json({ error: error.message });
  return res.status(204).end();
}
