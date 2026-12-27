import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }
  const cutoff = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  await supabaseAdmin().from("orders").update({ status: "expired" }).eq("status", "pending").lt("created_at", cutoff);
  return NextResponse.json({ ok: true });
}
