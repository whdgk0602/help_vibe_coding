import { timingSafeEqual } from "node:crypto";
import { markOverdueReminded } from "@/server/invoices";

function isCron(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

export async function GET(request: Request) {
  if (!isCron(request)) return new Response("Unauthorized", { status: 401 });
  const count = await markOverdueReminded(new Date().toISOString().slice(0, 10));
  return Response.json({ count });
}
