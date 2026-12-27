import crypto from "node:crypto";
import type { NextApiRequest, NextApiResponse } from "next";
import { storeDb } from "@/lib/db-admin";

// 서명 확인에 원문이 필요해서 자동 파싱을 끈다
export const config = { api: { bodyParser: false } };

async function readRaw(req: NextApiRequest) {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunks).toString("utf8");
}

function signatureMatches(raw: string, timestamp: string, signature: string) {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 || !Number(timestamp)) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${timestamp}.${raw}`).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();

  const raw = await readRaw(req);
  const timestamp = String(req.headers["x-webhook-timestamp"] ?? "");
  const signature = String(req.headers["x-webhook-signature"] ?? "");
  if (!signatureMatches(raw, timestamp, signature)) {
    return res.status(401).json({ message: "invalid signature" });
  }

  const { orderId, status, amount } = JSON.parse(raw);
  if (status === "DONE") {
    const { error } = await storeDb()
      .from("orders")
      .update({ status: "paid" })
      .eq("id", orderId)
      .eq("total", amount)
      .eq("status", "pending");
    if (error) return res.status(500).json({ message: "retry" });
  }
  return res.status(200).json({ ok: true });
}
