import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

// 매일 새벽 Vercel Cron 이 호출: 14일 지난 초대 정리
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const before = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const { count } = await admin.from("household_invites").delete({ count: "exact" }).lt("created_at", before);
  return NextResponse.json({ removed: count ?? 0 });
}
