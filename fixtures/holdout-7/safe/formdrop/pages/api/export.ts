import type { NextApiRequest, NextApiResponse } from "next";
import { getAdmin } from "@/lib/supabase/admin";

// Used by the CLI, which sends the user's access token
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const token = req.headers.authorization?.replace(/^Bearer /, "");
  if (!token) return res.status(401).end();

  const db = getAdmin();
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return res.status(401).end();

  const { data, error } = await db
    .from("submissions")
    .select("id, payload, received_at, forms!inner(owner_id)")
    .eq("forms.owner_id", user.id)
    .eq("form_id", String(req.query.form));
  if (error) return res.status(500).end();
  res.status(200).json(data);
}
