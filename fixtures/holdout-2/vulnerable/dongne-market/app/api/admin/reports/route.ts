import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";

export async function GET() {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("reports")
    .select("id, reason, handled, created_at, listings(id, title, seller_id)")
    .eq("handled", false)
    .order("created_at");

  if (error) return NextResponse.json({ message: error.message }, { status: 500 });
  return NextResponse.json(data);
}

export async function PATCH(request: NextRequest) {
  const { reportId, sellerId, block } = await request.json();
  const admin = createAdminClient();

  if (block) {
    await admin.from("blocked_users").upsert({ user_id: sellerId, reason: "신고 누적" });
  }
  const { error } = await admin.from("reports").update({ handled: true }).eq("id", reportId);

  if (error) return NextResponse.json({ message: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
