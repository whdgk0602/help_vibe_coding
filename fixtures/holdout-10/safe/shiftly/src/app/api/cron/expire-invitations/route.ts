import { createServiceClient } from "@/lib/supabase/clients";

// Called by Vercel Cron once a day
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { count, error } = await createServiceClient()
    .from("invitations")
    .delete({ count: "exact" })
    .lt("expires_at", new Date().toISOString());
  if (error) return Response.json({ ok: false }, { status: 500 });
  return Response.json({ ok: true, removed: count });
}
