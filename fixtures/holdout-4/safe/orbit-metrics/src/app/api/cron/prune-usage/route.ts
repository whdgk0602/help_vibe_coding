import { timingSafeEqual } from "node:crypto";
import { serviceClient } from "~/server/supabase";

function isFromScheduler(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

export async function GET(request: Request) {
  if (!isFromScheduler(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const { count, error } = await serviceClient()
    .from("usage_events")
    .delete({ count: "exact" })
    .lt("occurred_at", cutoff);
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ deleted: count });
}
