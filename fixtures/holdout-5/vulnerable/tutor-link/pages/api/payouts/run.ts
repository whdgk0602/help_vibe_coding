import { createClient } from "@supabase/supabase-js";
import type { NextApiRequest, NextApiResponse } from "next";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_ADMIN_KEY!);
  const { data, error } = await admin
    .from("payouts")
    .update({ paid_at: new Date().toISOString() })
    .is("paid_at", null)
    .select("id");
  if (error) return res.status(500).json({ error: error.message });
  return res.status(200).json({ processed: data.length });
}
