import type { NextApiRequest, NextApiResponse } from "next";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabaseClient";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();

  const token = req.headers.authorization?.replace(/^Bearer /, "");
  if (!token) return res.status(401).json({ error: "Missing token" });

  // Act as the caller so RLS applies
  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data, error: authError } = await supabase.auth.getUser(token);
  if (authError || !data.user) return res.status(401).json({ error: "Invalid token" });

  const { eventId, guests = 0, note = null } = req.body;
  const { error } = await supabase
    .from("rsvps")
    .upsert({ event_id: eventId, user_id: data.user.id, guests, note });
  if (error) return res.status(400).json({ error: error.message });
  return res.status(200).json({ ok: true });
}
