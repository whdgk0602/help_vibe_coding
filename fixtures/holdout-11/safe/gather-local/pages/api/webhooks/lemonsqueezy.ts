import type { NextApiRequest, NextApiResponse } from "next";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "@/lib/supabaseClient";
import { verifySignature } from "@/lib/verifySignature";

export const config = { api: { bodyParser: false } };

async function readRaw(req: NextApiRequest) {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunks);
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();

  const raw = await readRaw(req);
  if (!verifySignature(raw, req.headers["x-signature"])) {
    return res.status(401).json({ error: "Invalid signature" });
  }

  const payload = JSON.parse(raw.toString("utf8"));
  const userId = payload.meta?.custom_data?.user_id;
  if (!userId) return res.status(200).json({ skipped: true });

  const admin = createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const active = payload.data.attributes.status === "active";
  const { error } = await admin.from("organizer_plans").upsert({
    user_id: userId,
    plan: active ? "pro" : "free",
    subscription_id: String(payload.data.id),
    renews_at: payload.data.attributes.renews_at,
  });
  if (error) return res.status(500).json({ error: error.message });
  return res.status(200).json({ ok: true });
}
