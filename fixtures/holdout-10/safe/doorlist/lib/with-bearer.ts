import type { NextApiRequest, NextApiResponse } from "next";
import type { User } from "@supabase/supabase-js";
import { adminDb } from "@/lib/supabase/admin";

type Handler = (req: NextApiRequest, res: NextApiResponse, user: User) => Promise<unknown>;

// The door scanner app sends the Supabase access token as a bearer token
export const withBearer = (handler: Handler) => async (req: NextApiRequest, res: NextApiResponse) => {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Missing token" });
  const { data, error } = await adminDb.auth.getUser(token);
  if (error || !data.user) return res.status(401).json({ error: "Invalid token" });
  return handler(req, res, data.user);
};
