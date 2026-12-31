import crypto from "node:crypto";
import type { NextApiRequest, NextApiResponse } from "next";
import { serviceClient } from "@/lib/api";

export const config = { api: { bodyParser: false } };

async function readBody(req: NextApiRequest) {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunks);
}

function isGenuine(raw: Buffer, header: string | string[] | undefined) {
  const secret = process.env.LEMONSQUEEZY_WEBHOOK_SECRET;
  if (!secret || typeof header !== "string") return false;
  const expected = Buffer.from(crypto.createHmac("sha256", secret).update(raw).digest("hex"), "utf8");
  const received = Buffer.from(header, "utf8");
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();

  const raw = await readBody(req);
  if (!isGenuine(raw, req.headers["x-signature"])) return res.status(401).json({ error: "invalid signature" });

  const event = JSON.parse(raw.toString("utf8"));
  if (event.meta.event_name === "order_created") {
    const { course_id, user_id } = event.meta.custom_data;
    const { error } = await serviceClient()
      .from("enrollments")
      .upsert({ course_id: Number(course_id), student_id: user_id });
    if (error) return res.status(500).json({ error: error.message });
  }
  return res.status(200).json({ ok: true });
}
