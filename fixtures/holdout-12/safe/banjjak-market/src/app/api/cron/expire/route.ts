import { asAdmin } from "@/lib/supabase.server";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { data, error } = await asAdmin()
    .from("listings")
    .update({ status: "hidden" })
    .lt("expires_at", new Date().toISOString())
    .eq("status", "active")
    .select("id");
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ hidden: data.length });
}
